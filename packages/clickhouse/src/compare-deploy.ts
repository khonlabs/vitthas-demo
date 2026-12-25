import type { Deploy, LayerTimes } from '@vitthas/contracts'
import {
  type CompareWindow,
  type Comparison,
  compareSamples,
  compareWindows,
  EMPTY_SAMPLE,
  type Sample,
} from '@vitthas/core'
import type { ClickHouse } from './client'
import { count, epochMs, instant, rawAs } from './expressions'

type RouteSample = Sample & {
  routeId: string
  method: string
  path: string
  /** เวลาเฉลี่ยที่ trace ใช้ในบริการที่ deploy เอง ไม่รวมบริการอื่น */
  ownMs: number
  firstAt: number
  lastAt: number
}

/** ผลของ deploy ต่อ route หนึ่ง */
export type RouteImpact = Comparison & {
  routeId: string
  method: string
  path: string
  /** เวลาที่เพิ่มขึ้นในบริการที่ deploy เอง ใช้หาตัวการเมื่อหลายบริการ deploy พร้อมกัน */
  ownDelta: number
  baseline: Sample
  /** คำขอแรกและล่าสุดที่รันบนเวอร์ชันใหม่ในช่วงที่เทียบ */
  firstAt: number
  lastAt: number
  window: CompareWindow
}

/** บริการที่ deploy ใช้เลือก trace ที่ผ่านบริการนั้น */
export type DeployTarget = Pick<Deploy, 'service' | 'environment' | 'version'>

type Filter = { is: 'in' | 'notIn'; values: string[] }

/** trace ก่อนหรือหลัง deploy */
export type Side = {
  from: number
  to: number
  /** เวอร์ชันของบริการที่ deploy ซึ่ง trace นั้นผ่านจริง ไม่ระบุคือทุกเวอร์ชัน */
  version?: Filter
}

export const sidesOf = (
  { version }: DeployTarget,
  { from, deployedAt, start, to }: CompareWindow,
): { before: Side; after: Side } => ({
  before: { from, to: deployedAt, version: { is: 'notIn', values: [version] } },
  // บริการที่ไม่ส่ง service.version แยกได้ด้วยเวลาอย่างเดียว
  after: { from: start, to, version: { is: 'in', values: [version, ''] } },
})

const SUCCEEDED = 'NOT failed AND status_code < 400'
const LOG_DURATION = 'log(greatest(duration_ms, 0.001))'

/**
 * จุดเข้าระบบของ trace ที่ผ่านบริการหนึ่งในช่วงหนึ่ง
 * ผู้ใช้รู้สึกถึงคำขอทั้งเส้น จึงวัดที่จุดเข้าระบบ แต่เลือก trace จากเวอร์ชันของบริการที่ deploy
 */
export function entriesThrough(
  { query }: ClickHouse,
  projectId: string,
  { service, environment }: DeployTarget,
  { from, to, version }: Side,
) {
  let deployed = query
    .table('requests')
    .select(['trace_id', rawAs<number, 'own_ms'>('sum(arraySum(mapValues(service_layers)))', 'own_ms')])
    .where('project_id', 'eq', projectId)
    .where('start_time', 'gte', instant(from))
    .where('start_time', 'lt', instant(to))
    .where('service', 'eq', service)
    .where('environment', 'eq', environment)
    .groupBy('trace_id')
  if (version) deployed = deployed.where('service_version', version.is, version.values)
  return query
    .table('requests')
    .withCTE('deployed', deployed)
    .innerJoin('deployed', 'trace_id', 'deployed.trace_id')
    .where('project_id', 'eq', projectId)
    .where('start_time', 'gte', instant(from))
    .where('start_time', 'lt', instant(to))
    .where('is_root', 'eq', true)
}

async function samplesOf(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget,
  side: Side,
  routes?: Filter,
): Promise<Map<string, RouteSample>> {
  let entries = entriesThrough(clickhouse, projectId, deploy, side)
  if (routes) entries = entries.where('route_id', routes.is, routes.values)
  const rows = await entries
    .select([
      'route_id',
      'method',
      'route',
      count('total'),
      count('failures', 'failed'),
      count('successes', SUCCEEDED),
      rawAs<number, 'p95'>(`quantileTDigestIf(0.95)(duration_ms, ${SUCCEEDED})`, 'p95'),
      rawAs<number, 'log_mean'>(`avgIf(${LOG_DURATION}, ${SUCCEEDED})`, 'log_mean'),
      rawAs<number, 'log_variance'>(`varSampIf(${LOG_DURATION}, ${SUCCEEDED})`, 'log_variance'),
      rawAs<Record<string, number>, 'layer_times'>(`sumMapIf(layers, ${SUCCEEDED})`, 'layer_times'),
      rawAs<number, 'own_mean'>(`avgIf(own_ms, ${SUCCEEDED})`, 'own_mean'),
      epochMs('min(start_time)', 'first_ms'),
      epochMs('max(start_time)', 'last_ms'),
    ])
    .groupBy(['route_id', 'method', 'route'])
    .execute()
  return new Map(
    rows.map((row) => [
      row.route_id,
      {
        routeId: row.route_id,
        method: row.method,
        path: row.route,
        count: row.total,
        failures: row.failures,
        successes: row.successes,
        p95: row.p95 || 0,
        logMean: row.log_mean || 0,
        logVariance: row.log_variance || 0,
        layers: Object.fromEntries(
          Object.entries(row.layer_times).map(([layer, sum]) => [layer, sum / row.successes]),
        ) as LayerTimes,
        ownMs: row.own_mean || 0,
        firstAt: row.first_ms,
        lastAt: row.last_ms,
      },
    ]),
  )
}

async function compareWithin(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget,
  window: CompareWindow,
  routes?: Filter,
): Promise<RouteImpact[]> {
  const sides = sidesOf(deploy, window)
  const [before, after] = await Promise.all([
    samplesOf(clickhouse, projectId, deploy, sides.before, routes),
    samplesOf(clickhouse, projectId, deploy, sides.after, routes),
  ])
  return [...after.values()].map((sample) => {
    const baseline = before.get(sample.routeId)
    return {
      ...compareSamples(baseline ?? EMPTY_SAMPLE, sample),
      routeId: sample.routeId,
      method: sample.method,
      path: sample.path,
      ownDelta: sample.ownMs - (baseline?.ownMs ?? 0),
      baseline: baseline ?? EMPTY_SAMPLE,
      firstAt: sample.firstAt,
      lastAt: sample.lastAt,
      window,
    }
  })
}

type CompareOptions = {
  /** เวลาของทุก deploy ในโปรเจกต์ที่อยู่ใกล้กัน */
  neighbours: number[]
  now: number
}

/**
 * เทียบทุก route ที่ผ่านบริการที่ deploy ระหว่างเวอร์ชันก่อนหน้ากับเวอร์ชันใหม่
 * เริ่มจากช่วงใกล้ deploy ก่อน เฉพาะ route ที่คำขอน้อยเกินสรุปจึงดูช่วงที่กว้างขึ้น
 */
export async function compareDeploy(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget & Pick<Deploy, 'ts'>,
  { neighbours, now }: CompareOptions,
): Promise<RouteImpact[]> {
  const [near, wide] = compareWindows(deploy.ts, neighbours, now)
  const impacts = await compareWithin(clickhouse, projectId, deploy, near!)
  const sure = impacts.filter((impact) => impact.verdict !== 'unsure')
  if (!wide) return impacts
  const others = { is: 'notIn' as const, values: sure.map((impact) => impact.routeId) }
  return [...sure, ...(await compareWithin(clickhouse, projectId, deploy, wide, others))]
}

/** คำขอช่วงหนึ่งของ route ไม่ว่ารันบนเวอร์ชันไหน ใช้ดูว่าปัญหาจาก deploy ยังอยู่หรือหายแล้ว */
export async function sampleRoutes(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget,
  routes: string[],
  window: { from: number; to: number },
): Promise<Map<string, Sample & { lastAt: number }>> {
  return samplesOf(clickhouse, projectId, deploy, window, { is: 'in', values: routes })
}
