import type { Deploy, LayerTimes } from '@vitthas/contracts'
import {
  compareSamples,
  type CompareWindow,
  compareWindows,
  type Comparison,
  EMPTY_SAMPLE,
  type Sample,
} from '@vitthas/core'
import type { ClickHouse } from './client'
import { count, epochMs, instant, rawAs } from './expressions'
import { type CountedProject, healthChecksOf } from './health-checks'

type RouteSample = Sample & {
  routeId: string
  method: string
  path: string
  /** Average time a trace spends in the deployed service itself, without other services */
  ownMs: number
  firstAt: number
  lastAt: number
}

/** The effect of a deploy on one route */
export type RouteImpact = Comparison & {
  routeId: string
  method: string
  path: string
  /** Extra time inside the deployed service. Finds the culprit when several services deploy together. */
  ownDelta: number
  baseline: Sample
  /** First and last request on the new version in the compared period */
  firstAt: number
  lastAt: number
  window: CompareWindow
}

/** The deployed service, used to pick traces that pass through it */
export type DeployTarget = Pick<Deploy, 'service' | 'environment' | 'version'>

type Filter = { is: 'in' | 'notIn'; values: string[] }

/** Traces before or after the deploy */
export type Side = {
  from: number
  to: number
  /** The version of the deployed service that the trace really passed through. Leave out for every version. */
  version?: Filter
}

export const sidesOf = (
  { version }: DeployTarget,
  { from, deployedAt, start, to }: CompareWindow,
): { before: Side; after: Side } => ({
  before: { from, to: deployedAt, version: { is: 'notIn', values: [version] } },
  // A service that sends no service.version can only be split by time
  after: { from: start, to, version: { is: 'in', values: [version, ''] } },
})

const SUCCEEDED = 'NOT failed AND status_code < 400'
const LOG_DURATION = 'log(greatest(duration_ms, 0.001))'

/**
 * Entry points of traces that pass through a service in a period.
 * Users feel the whole request, so it is measured at the entry point, but traces are picked by the version of the deployed service.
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
  /** Times of every nearby deploy in the project */
  neighbours: number[]
  now: number
}

/**
 * Compares every route through the deployed service between the previous version and the new one.
 * Starts with the period close to the deploy. Only routes with too few requests look at a wider one.
 *
 * Nobody waits for a health check, so its speed says nothing. One that starts to fail is worth knowing, so only that is reported.
 */
export async function compareDeploy(
  clickhouse: ClickHouse,
  project: CountedProject,
  deploy: DeployTarget & Pick<Deploy, 'ts'>,
  options: CompareOptions,
): Promise<RouteImpact[]> {
  const [impacts, healthChecks] = await Promise.all([
    compareRoutes(clickhouse, project.id, deploy, options),
    healthChecksOf(clickhouse, project, { from: deploy.ts }),
  ])
  const isHealthCheck = new Set(healthChecks.map(({ id }) => id))
  return impacts.flatMap((impact) => {
    if (!isHealthCheck.has(impact.routeId)) return [impact]
    return impact.errors === 'more' ? [{ ...impact, latency: 'same' as const }] : []
  })
}

async function compareRoutes(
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

/** Requests of a route in a period. Without a version it tells whether a problem from a deploy is still there or gone. */
export async function sampleRoutes(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget,
  routes: string[],
  side: Side,
): Promise<Map<string, Sample & { lastAt: number }>> {
  return samplesOf(clickhouse, projectId, deploy, side, { is: 'in', values: routes })
}
