import { type ClickHouse, type CountedProject, healthChecksOf, instant, rawAs } from '@vitthas/clickhouse'
import type { Range, RouteDetail, RouteStats, ScopeQuery } from '@vitthas/contracts'
import { averageLayers, selectRequests, STATS, summariesOf, toStats } from './requests'
import { slotOf, type TimeBuckets, windowOf } from './window'

/** How many examples a route page shows. The requests page has them all. */
const EXAMPLES = 6

type Selection = { service?: string; route?: string }

/** Counts every call to a route, including calls from other services and background jobs, so it matches what opens on click. */
async function statsIn(
  { query }: ClickHouse,
  projectId: string,
  { service, route }: Selection,
  window: TimeBuckets,
): Promise<Omit<RouteStats, 'healthCheck'>[]> {
  let rows = query
    .table('requests')
    .where('project_id', 'eq', projectId)
    .where('start_time', 'gte', instant(window.from))
    .where('start_time', 'lt', instant(window.to))
  if (service) rows = rows.where('service', 'eq', service)
  if (route) rows = rows.where('route_id', 'eq', route)
  const found = await rows
    .select([
      'route_id',
      'service',
      'method',
      'route',
      rawAs<string, 'latest_framework'>('argMax(framework, start_time)', 'latest_framework'),
      rawAs<Record<string, number>, 'layer_times'>('sumMap(layers)', 'layer_times'),
      rawAs<(number | null)[], 'trend'>(
        `quantileTDigestResample(0.95, 0, ${window.buckets}, 1)(duration_ms, ${slotOf('start_time', window)})`,
        'trend',
      ),
      ...STATS,
    ])
    .groupBy(['route_id', 'service', 'method', 'route'])
    .orderBy('route_id')
    .execute()
  return found.map((row) => ({
    ...toStats(row),
    id: row.route_id,
    method: row.method,
    path: row.route,
    service: row.service,
    framework: row.latest_framework,
    layers: averageLayers(row.layer_times, row.total),
    trend: row.trend,
  }))
}

export async function listRoutes(
  clickhouse: ClickHouse,
  project: CountedProject,
  { range, service }: ScopeQuery,
): Promise<RouteStats[]> {
  const window = windowOf(range)
  const [routes, healthChecks] = await Promise.all([
    statsIn(clickhouse, project.id, { service }, window),
    healthChecksOf(clickhouse, project, { from: window.from, service }),
  ])
  const isHealthCheck = new Set(healthChecks.map(({ id }) => id))
  return routes.map((route) => ({ ...route, healthCheck: isHealthCheck.has(route.id) }))
}

/** A route that has been seen before but had no calls in the selected range. */
async function quietRoute(
  { query }: ClickHouse,
  projectId: string,
  route: string,
): Promise<Omit<RouteStats, 'healthCheck'> | null> {
  const [known] = await query
    .table('request_stats_1m')
    .select(['service', 'framework', 'method', 'route'])
    .where('project_id', 'eq', projectId)
    .where('route_id', 'eq', route)
    .orderBy('minute', 'DESC')
    .limit(1)
    .execute()
  if (!known) return null
  const { service, framework, method, route: path } = known
  return { ...toStats(undefined), id: route, method, path, service, framework, layers: {}, trend: [] }
}

export async function routeDetailOf(
  clickhouse: ClickHouse,
  project: CountedProject,
  routeId: string,
  range: Range,
): Promise<RouteDetail | null> {
  const window = windowOf(range)
  const [[active], [healthCheck], all, failures] = await Promise.all([
    statsIn(clickhouse, project.id, { route: routeId }, window),
    healthChecksOf(clickhouse, project, { route: routeId }),
    selectRequests(clickhouse, project, { route: routeId }, window),
    selectRequests(clickhouse, project, { route: routeId, status: 'error' }, window),
  ])
  const route = active ?? (await quietRoute(clickhouse, project.id, routeId))
  if (!route) return null
  const [slowest, failed] = await Promise.all([
    summariesOf(all, { sort: 'duration', order: 'desc', limit: EXAMPLES }),
    summariesOf(failures, { sort: 'time', order: 'desc', limit: EXAMPLES }),
  ])
  return { route: { ...route, healthCheck: !!healthCheck }, slowest, failed }
}
