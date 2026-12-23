import type { z } from 'zod'
import { HOUR, MIN, NOW } from '~/lib/clock'
import type { Deploy, DeployDetailSchema, Insight, LayerTimes, RouteCompare, Scope } from '~/schemas'
import { meanLayers, statsOf } from './aggregate'
import { errorGroups, firstSeen } from './errors'
import type { ProjectDef, RouteDef } from './projects/types'
import { dataset, type TraceRecord } from './traces'

const COMPARE_MS = 2 * HOUR
/** คำขอน้อยกว่านี้ค่าที่ต่างกันอาจเป็นแค่ความบังเอิญ */
const MIN_REQUESTS = 30

function verdictOf(before: RouteCompare['before'], after: RouteCompare['after']): RouteCompare['verdict'] {
  if (before.count < MIN_REQUESTS || after.count < MIN_REQUESTS) return 'unsure'
  if (after.errorRate > 0.04 && after.errorRate > before.errorRate * 3) return 'errors'
  const ratio = after.p95 / before.p95
  if (ratio > 1.5) return 'slower'
  if (ratio < 0.67) return 'faster'
  return 'same'
}

function sideOf(project: ProjectDef, route: RouteDef, from: number, to: number) {
  const own = dataset(project).traces.filter((t) => t.routeId === route.id && t.ts >= from && t.ts < to)
  return { ...statsOf(own), layers: meanLayers(own) }
}

function compareRoute(project: ProjectDef, route: RouteDef, deploy: Deploy): RouteCompare {
  const before = sideOf(project, route, deploy.ts - COMPARE_MS, deploy.ts)
  const after = sideOf(project, route, deploy.ts, deploy.ts + COMPARE_MS)
  const layers = Object.keys(before.layers) as (keyof LayerTimes)[]
  const [top] = layers
    .map((layer) => ({ layer, delta: after.layers[layer] - before.layers[layer] }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  return {
    routeId: route.id,
    method: route.method,
    path: route.path,
    before,
    after,
    verdict: verdictOf(before, after),
    topLayer: top.layer,
    topLayerDelta: top.delta,
  }
}

const compareRoutes = (project: ProjectDef, deploy: Deploy) =>
  project.routes.filter((r) => r.via.includes(deploy.service)).map((r) => compareRoute(project, r, deploy))

export function getDeploy(project: ProjectDef, id: string): z.input<typeof DeployDetailSchema> | null {
  const deploy = project.deploys.find((d) => d.id === id)
  if (!deploy) return null
  return {
    deploy,
    windowMinutes: COMPARE_MS / MIN,
    afterMinutes: Math.min(COMPARE_MS, NOW - deploy.ts) / MIN,
    routes: compareRoutes(project, deploy),
    newErrors: errorGroups(project)
      .filter((g) => g.suspectDeploy?.id === id)
      .map(({ fingerprint, type, message, count }) => ({ fingerprint, type, message, count })),
  }
}

export const listDeploys = (project: ProjectDef, service: Scope['service']) =>
  project.deploys
    .filter((d) => service === 'all' || d.service === service)
    .map((d) => getDeploy(project, d.id)!)
    .reverse()

const isWorse = ({ verdict }: Pick<RouteCompare, 'verdict'>) => verdict === 'slower' || verdict === 'errors'

/** ชั่วโมงล่าสุดยังแย่เหมือนตอนเพิ่ง deploy หรือยังมีคำขอไม่พอจะบอกว่าหายแล้ว */
function isOngoing(project: ProjectDef, { routeId, before }: RouteCompare) {
  const route = project.routes.find((r) => r.id === routeId)!
  const verdict = verdictOf(before, sideOf(project, route, NOW - HOUR, NOW))
  return isWorse({ verdict }) || verdict === 'unsure'
}

/**
 * route ที่ยังแย่อยู่ตั้งแต่ deploy ไม่ขึ้นกับช่วงเวลาที่เลือกดู ปัญหาที่ยังไม่หายจึงไม่หลุดจากหน้าจอ
 * ที่ล้มเหลวอยู่ก่อนที่ช้า แล้วเรียงจาก deploy ล่าสุด
 */
export const insightsOf = (project: ProjectDef, service: Scope['service']): Insight[] =>
  project.deploys
    .filter((d) => service === 'all' || d.service === service)
    .toReversed()
    .flatMap((deploy) =>
      compareRoutes(project, deploy)
        .filter((route) => isWorse(route) && isOngoing(project, route))
        .map((route) => ({ deploy, route, sampleTraceId: sampleOf(project, route, deploy).id })),
    )
    .sort((a, b) => Number(b.route.verdict === 'errors') - Number(a.route.verdict === 'errors'))

/** trace ตัวอย่างหลัง deploy: ถ้าปัญหาคือ error เอาอันที่ล้มเหลวด้วยสาเหตุใหม่ ถ้าช้าเอาอันที่ใกล้ p95 */
function sampleOf(project: ProjectDef, route: RouteCompare, deploy: Deploy): TraceRecord {
  const after = dataset(project).traces.filter((t) => t.routeId === route.routeId && t.ts >= deploy.ts)
  if (route.verdict === 'errors') {
    const failed = after.filter((t) => t.fingerprint)
    return failed.find((t) => firstSeen(project, t.fingerprint!) >= deploy.ts) ?? failed[0]
  }
  const distance = (t: TraceRecord) => Math.abs(t.duration - route.after.p95)
  return after.filter((t) => !t.failed).reduce((a, b) => (distance(b) < distance(a) ? b : a))
}
