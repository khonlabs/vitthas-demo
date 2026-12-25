import { type ClickHouse, epochMs, instant, rawAs } from '@vitthas/clickhouse'
import type { ProjectActivity, RouteRef, Service } from '@vitthas/contracts'

/** Routes that nobody has called for longer than this are left out of the list. */
const ROUTE_AGE_MS = 7 * 24 * 60 * 60_000

type Catalog = { services: Service[]; routes: RouteRef[] }

/** Services and routes come from incoming traces, so users never register them. */
export async function listCatalog({ query }: ClickHouse, projectIds: string[]) {
  const [services, routes] = await Promise.all([
    query
      .table('service_versions')
      .select([
        'project_id',
        'service',
        rawAs<string, 'latest_framework'>('argMax(framework, last_seen)', 'latest_framework'),
        rawAs<boolean, 'only_jobs'>('min(is_worker)', 'only_jobs'),
      ])
      .where('project_id', 'in', projectIds)
      .groupBy(['project_id', 'service'])
      .orderBy('service')
      .execute(),
    query
      .table('request_stats_1m')
      .select(['project_id', 'route_id', 'service', 'method', 'route'])
      .where('project_id', 'in', projectIds)
      .where('minute', 'gte', instant(Date.now() - ROUTE_AGE_MS))
      .groupBy(['project_id', 'route_id', 'service', 'method', 'route'])
      .orderBy('route')
      .orderBy('method')
      .execute(),
  ])
  const servicesOf = Map.groupBy(services, (row) => row.project_id)
  const routesOf = Map.groupBy(routes, (row) => row.project_id)
  return {
    of: (projectId: string): Catalog => ({
      services: (servicesOf.get(projectId) ?? []).map((row) => ({
        id: row.service,
        framework: row.latest_framework,
        kind: row.only_jobs ? 'worker' : 'http',
      })),
      routes: (routesOf.get(projectId) ?? []).map((row) => ({
        id: row.route_id,
        method: row.method,
        path: row.route,
        service: row.service,
      })),
    }),
  }
}

/** When data first and last arrived. Tells users that connecting their app worked. */
export async function activityOf({ query }: ClickHouse, projectId: string): Promise<ProjectActivity> {
  const requests = query
    .table('requests')
    .select(['trace_id', 'service', 'framework', 'method', 'route', epochMs('start_time', 'ts')])
    .where('project_id', 'eq', projectId)
    .where('is_root', 'eq', true)
    .limit(1)
  const [[first], [last]] = await Promise.all([
    requests.orderBy('start_time', 'ASC').execute(),
    requests.orderBy('start_time', 'DESC').execute(),
  ])
  return {
    firstTrace: first
      ? {
          id: first.trace_id,
          service: first.service,
          framework: first.framework,
          method: first.method,
          path: first.route,
        }
      : null,
    lastSeenAt: last?.ts ?? null,
  }
}
