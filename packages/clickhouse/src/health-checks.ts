import type { PredicateExpression, PredicateLiteral } from '@hypequery/clickhouse'
import type { HealthCheckRoute } from '@vitthas/contracts'
import type { ClickHouse } from './client'
import { instant, rawAs } from './expressions'

/** A project to read, and the paths of its requests that must not be counted */
export type CountedProject = { id: string; healthCheckPaths: string[] }

const MINUTE = 60_000

/** `x` before the start of the text, which no text has */
const MATCHES_NOTHING = 'x^'

/** One pattern for `match(lower(route), ...)`. Only ClickHouse runs it, because its engine stays fast whatever people write. */
export function healthCheckPattern(paths: string[]) {
  if (paths.length === 0) return MATCHES_NOTHING
  const patterns = paths.map((path) =>
    path
      .toLowerCase()
      .replace(/\/+$/, '')
      .replace(/[\\^$.|?+()[\]{}]/g, '\\$&')
      .replace(/\*+/g, '.*'),
  )
  return `^(${patterns.join('|')})/?$`
}

/** The part of hypequery's builder that works with any table that has a `route` */
type Predicates = {
  fn: (name: string, ...args: (PredicateExpression | PredicateLiteral)[]) => PredicateExpression
  raw: (sql: string) => PredicateExpression
  value: (value: string) => PredicateLiteral
}

/** For `where`: only health checks */
export const isHealthCheck = (paths: string[]) => (is: Predicates) =>
  is.fn('match', is.raw('lower(route)'), is.value(healthCheckPattern(paths)))

/** For `where`: only requests that count */
export const isCounted = (paths: string[]) => (is: Predicates) => is.fn('not', isHealthCheck(paths)(is))

type Selection = {
  /** Leave out for as far back as there is data */
  from?: number
  service?: string
  route?: string
}

/** Every route that counts as a health check and how often it was called, busiest first. Reads per-minute stats, so no request is scanned. */
export async function healthChecksOf(
  { query }: ClickHouse,
  { id, healthCheckPaths }: CountedProject,
  { from, service, route }: Selection,
): Promise<HealthCheckRoute[]> {
  let rows = query
    .table('request_stats_1m')
    .where('project_id', 'eq', id)
    .where(isHealthCheck(healthCheckPaths))
  // The minute that `from` falls in started before it
  if (from) rows = rows.where('minute', 'gt', instant(from - MINUTE))
  if (route) rows = rows.where('route_id', 'eq', route)
  if (service) rows = rows.where('service', 'eq', service)
  const found = await rows
    .select([
      'route_id',
      'service',
      'method',
      'route',
      rawAs<number, 'total'>('sum(requests)', 'total'),
      rawAs<number, 'failed'>('sum(failures)', 'failed'),
    ])
    .groupBy(['route_id', 'service', 'method', 'route'])
    .orderBy('total', 'DESC')
    .execute()
  return found.map((row) => ({
    id: row.route_id,
    service: row.service,
    method: row.method,
    path: row.route,
    count: row.total,
    failures: row.failed,
  }))
}
