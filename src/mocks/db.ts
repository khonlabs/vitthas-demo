import type { z } from 'zod'
import { NOW } from '~/lib/clock'
import type {
  OverviewSchema,
  Points,
  Project,
  ProjectSummary,
  Range,
  RequestsPageSchema,
  RequestsSearch,
  RouteDetailSchema,
  RouteStats,
  SamplingPolicy,
  SamplingResultSchema,
  Scope,
  TimelineSchema,
  TraceDetailSchema,
} from '~/schemas'
import { bucketsOf, isJob, meanLayers, quantile, RANGE, statsOf, trendOf } from './aggregate'
import { insightsOf } from './deploys'
import { errorGroups } from './errors'
import { PROJECTS } from './projects'
import type { ProjectDef, RouteDef } from './projects/types'
import { dataset, SPAN_MS, spansOf, type TraceRecord, versionAt } from './traces'

const between = (project: ProjectDef, from: number, to: number, service = 'all') =>
  dataset(project).traces.filter(
    (t) => t.ts > from && t.ts <= to && (service === 'all' || t.parts.has(service)),
  )

const inRange = (project: ProjectDef, { range, service }: Pick<Scope, 'range' | 'service'>) =>
  between(project, NOW - RANGE[range].ms, NOW, service)

/** งานเบื้องหลังใช้เวลานานตามปกติ ถ้ารวมด้วยจะบังอาการช้าของ HTTP จึงนับเมื่อเลือก worker เท่านั้น */
const forCharts = (project: ProjectDef, service: string, traces: TraceRecord[]) =>
  project.services[service]?.kind === 'worker' ? traces : traces.filter((t) => !isJob(t))

const deploysIn = (project: ProjectDef, range: Range, services: string[] | 'all') =>
  project.deploys.filter(
    (d) => d.ts > NOW - RANGE[range].ms && (services === 'all' || services.includes(d.service)),
  )

/* ---------- โปรเจค ---------- */

export const listProjects = (): Project[] =>
  PROJECTS.map(({ id, name, description, services, routes }) => ({
    id,
    name,
    description,
    services: Object.entries(services).map(([service, { framework, kind }]) => ({
      id: service,
      framework,
      kind,
    })),
    routes: routes.map((r) => ({ id: r.id, method: r.method, path: r.path, service: r.service, via: r.via })),
  }))

export const summarizeProjects = (range: Range): ProjectSummary[] =>
  PROJECTS.map((project) => {
    const http = forCharts(project, 'all', inRange(project, { range, service: 'all' }))
    return {
      id: project.id,
      stats: statsOf(http),
      trend: trendOf(http, range, 24),
      openErrors: errorGroups(project).filter((g) => g.status === 'open').length,
      insights: insightsOf(project, deploysIn(project, range, 'all')),
    }
  })

/* ---------- ภาพรวมและ route ---------- */

export function getOverview(project: ProjectDef, { range, service }: Scope): z.input<typeof OverviewSchema> {
  const { ms } = RANGE[range]
  const traces = inRange(project, { range, service })
  const http = forCharts(project, service, traces)
  const before = forCharts(project, service, between(project, NOW - 2 * ms, NOW - ms, service))
  return {
    stats: statsOf(http),
    previous: 2 * ms <= SPAN_MS ? statsOf(before) : null,
    insights: insightsOf(project, deploysIn(project, range, service === 'all' ? 'all' : [service])),
    services: Object.entries(project.services)
      .filter(([id]) => service === 'all' || id === service)
      .map(([id, { framework }]) => {
        const parts = traces.flatMap((t) => t.parts.get(id) ?? [])
        return {
          ...statsOf(parts),
          service: id,
          framework,
          version: versionAt(project, id, NOW),
          layers: meanLayers(parts),
        }
      }),
  }
}

/** คำขอที่แสดงบนกราฟ ทั้งจุดและแท่งต้องมาจากชุดเดียวกัน */
function charted(project: ProjectDef, { range, service }: Scope, routeId?: string) {
  const traces = inRange(project, { range, service })
  return routeId ? traces.filter((t) => t.routeId === routeId) : forCharts(project, service, traces)
}

export function getTimeline(
  project: ProjectDef,
  scope: Scope,
  routeId?: string,
): z.input<typeof TimelineSchema> {
  const { range, service } = scope
  const route = project.routes.find((r) => r.id === routeId)
  return {
    buckets: bucketsOf(charted(project, scope, routeId), range),
    bucketMs: RANGE[range].bucketMs,
    deploys: deploysIn(project, range, route?.via ?? (service === 'all' ? 'all' : [service])),
  }
}

export function getPoints(project: ProjectDef, scope: Scope, routeId?: string): Points {
  const shown = charted(project, scope, routeId)
  const routes = project.routes.map((r) => r.id)
  return {
    routes,
    id: shown.map((t) => t.id),
    ts: shown.map((t) => t.ts),
    duration: shown.map((t) => Math.round(t.duration * 10) / 10),
    route: shown.map((t) => routes.indexOf(t.routeId)),
    status: shown.map((t) => t.status),
  }
}

function routeStats(project: ProjectDef, route: RouteDef, own: TraceRecord[], range: Range): RouteStats {
  return {
    ...statsOf(own),
    id: route.id,
    method: route.method,
    path: route.path,
    service: route.service,
    framework: project.services[route.service].framework,
    layers: meanLayers(own),
    trend: trendOf(own, range),
  }
}

export function listRoutes(project: ProjectDef, { range, service }: Scope): RouteStats[] {
  const byRoute = Map.groupBy(inRange(project, { range, service }), (t) => t.routeId)
  return project.routes
    .filter((r) => service === 'all' || r.via.includes(service))
    .map((r) => routeStats(project, r, byRoute.get(r.id) ?? [], range))
}

export function getRoute(
  project: ProjectDef,
  id: string,
  range: Range,
): z.input<typeof RouteDetailSchema> | null {
  const route = project.routes.find((r) => r.id === id)
  if (!route) return null
  const own = inRange(project, { range, service: 'all' }).filter((t) => t.routeId === id)
  return {
    route: routeStats(project, route, own, range),
    slowest: own.toSorted((a, b) => b.duration - a.duration).slice(0, 6),
    failed: own.filter((t) => t.failed).slice(0, 6),
  }
}

/* ---------- คำขอและ trace ---------- */

const PAGE_SIZE = 25

const STATUS_FILTER: Record<NonNullable<RequestsSearch['status']>, (t: TraceRecord) => boolean> = {
  ok: (t) => t.status < 400,
  '4xx': (t) => t.status >= 400 && t.status < 500,
  error: (t) => t.failed,
}

export function listRequests(
  project: ProjectDef,
  { range, service }: Scope,
  search: RequestsSearch,
): z.input<typeof RequestsPageSchema> {
  const q = search.q?.trim().toLowerCase()
  const { min = 0, max = Number.POSITIVE_INFINITY, from = NOW - RANGE[range].ms, to = NOW } = search
  const all = between(project, from, to, service)
  // พื้นที่ที่ลากเลือกต้องได้คำขอชุดเดียวกับจุดบนกราฟ
  const pool = search.min === undefined || search.route ? all : forCharts(project, service, all)
  const found = pool.filter(
    (t) =>
      t.duration >= min &&
      t.duration <= max &&
      (!search.route || t.routeId === search.route) &&
      (!search.status || STATUS_FILTER[search.status](t)) &&
      (!q || t.id.startsWith(q) || `${t.method} ${t.path}`.toLowerCase().includes(q)),
  )
  if (search.sort === 'slow') found.sort((a, b) => b.duration - a.duration)
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE))
  const page = Math.min(search.page ?? 1, pages)
  return {
    total: found.length,
    page,
    pageSize: PAGE_SIZE,
    items: found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  }
}

export function getTrace(project: ProjectDef, id: string): z.input<typeof TraceDetailSchema> | null {
  const { traces } = dataset(project)
  const trace = traces.find((t) => t.id === id)
  const spans = spansOf(project, id)
  if (!trace || !spans) return null
  const siblings = traces.filter((t) => t.routeId === trace.routeId)
  return {
    trace,
    spans,
    // deploy ล่าสุดของบริการใดก็ได้ที่คำขอนี้ผ่าน
    deploy: project.deploys.findLast((d) => d.ts <= trace.ts && trace.parts.has(d.service)) ?? null,
    routeP50: quantile(
      siblings.map((t) => t.duration),
      0.5,
    ),
  }
}

/* ---------- tail-based sampling ---------- */

export function simulateSampling(
  project: ProjectDef,
  p: SamplingPolicy,
): z.input<typeof SamplingResultSchema> {
  const out = { total: 0, errors: 0, slow: 0, baseline: 0, dropped: 0, errorsTotal: 0, errorsLost: 0 }
  for (const t of dataset(project).traces) {
    out.total++
    if (t.failed) out.errorsTotal++
    // ใช้ trace id ตัดสิน ทุก span ของ trace เดียวกันจึงได้ผลเหมือนกัน
    const bucket = (Number.parseInt(t.id.slice(0, 8), 16) / 0xffffffff) * 100
    if (p.keepErrors && t.failed) out.errors++
    else if (t.duration >= p.slowMs) out.slow++
    else if (bucket < p.baselinePercent) out.baseline++
    else {
      out.dropped++
      if (t.failed) out.errorsLost++
    }
  }
  return out
}
