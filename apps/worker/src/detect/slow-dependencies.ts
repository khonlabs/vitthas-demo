import { count, epochMs, instant, isCounted, rawAs } from '@vitthas/clickhouse'
import { ms, routeLabel, shortHash, type SlowStretch, slowStretches } from '@vitthas/core'
import { requestsOn, suspectDeployOf } from '../suspect-deploy'
import { type DetectContext, type Finding, numbered, type Window } from './finding'

const HOUR = 60 * 60_000

/** More than half of the request is spent waiting, so the slowness comes from the dependency */
const MIN_SHARE = 0.5
const EXAMPLES = 20
const UNKNOWN_TARGET = 'an external service'

/** Time spent waiting for external services, without the time used by services that also send traces */
const WAIT = "service_layers['external']"
const waitedAtLeast = (ms: number) => `${WAIT} >= ${Number(ms)}`

type Route = { service: string; route_id: string; method: string; route: string }

const requestsIn = ({ clickhouse: { query }, project }: DetectContext, { from, to }: Window) =>
  query
    .table('requests')
    .where('project_id', 'eq', project.id)
    .where('start_time', 'gte', instant(from))
    .where('start_time', 'lt', instant(to))
    .where(isCounted(project.healthCheckPaths))

/** Requests per minute of every route that had a slow one */
function minutesOf(context: DetectContext, window: Window) {
  const slow = waitedAtLeast(context.slowMs)
  const slowRoutes = requestsIn(context, window)
    .where((is) => is.raw(slow))
    .select(['service', 'route_id'])
    .groupBy(['service', 'route_id'])
  return requestsIn(context, window)
    .withCTE('slow_routes', slowRoutes)
    .where((is) => is.raw('(service, route_id) IN (SELECT service, route_id FROM slow_routes)'))
    .select([
      'service',
      'route_id',
      'method',
      'route',
      rawAs<string, 'minute'>('toStartOfMinute(start_time)', 'minute'),
      count('total'),
      count('slow', slow),
      epochMs(`minIf(start_time, ${slow})`, 'firstSlow'),
      epochMs(`maxIf(start_time, ${slow})`, 'lastSlow'),
    ])
    .groupBy(['service', 'route_id', 'method', 'route', 'minute'])
    .orderBy('minute')
    .execute()
}

/** How long the route waits in its slow stretches and at other times */
async function waitsOf(context: DetectContext, window: Window, route: Route, stretches: SlowStretch[]) {
  const within = stretches
    .map(({ from, to }) => `toUnixTimestamp64Milli(start_time) BETWEEN ${from} AND ${to}`)
    .join(' OR ')
  const slow = waitedAtLeast(context.slowMs)
  const [waits] = await requestsIn(context, window)
    .where('service', 'eq', route.service)
    .where('route_id', 'eq', route.route_id)
    .select([
      rawAs<number, 'typical'>(`quantileTDigestIf(0.5)(${WAIT}, ${within})`, 'typical'),
      rawAs<number, 'share'>(
        `sumIf(${WAIT}, ${within}) / sumIf(arraySum(mapValues(service_layers)), ${within})`,
        'share',
      ),
      count('others', `NOT (${within})`),
      rawAs<number, 'usual'>(`quantileTDigestIf(0.5)(${WAIT}, NOT (${within}))`, 'usual'),
      epochMs('min(start_time)', 'observed_ms'),
      rawAs<[string, string], 'first'>(
        `argMinIf((environment, service_version), start_time, ${slow} AND (${within}))`,
        'first',
      ),
    ])
    .execute()
  return waits!
}

/** The dependency that the latest slow request waited for the longest. Null when sampling kept none. */
async function targetOf(
  { clickhouse: { query }, project, slowMs }: DetectContext,
  { service, route_id }: Route,
  { to }: SlowStretch,
) {
  const traces = await query
    .table('requests')
    .select(['trace_id'])
    .where('project_id', 'eq', project.id)
    .where('start_time', 'gte', instant(to - HOUR))
    .where('start_time', 'lte', instant(to))
    .where('route_id', 'eq', route_id)
    .where('sampled', 'eq', true)
    .where((is) => is.raw(waitedAtLeast(slowMs)))
    .orderBy('start_time', 'DESC')
    .limit(EXAMPLES)
    .execute()
  const [target] = await query
    .table('spans')
    .select([
      rawAs<string, 'target'>("coalesce(nullIf(attributes['server.address'], ''), name)", 'target'),
      rawAs<[string, string, number], 'longest'>(
        'argMax((trace_id, span_id, duration_ms), duration_ms)',
        'longest',
      ),
      rawAs<number, 'waited_ms'>('sum(self_ms)', 'waited_ms'),
    ])
    .where('project_id', 'eq', project.id)
    .where(
      'trace_id',
      'in',
      traces.map((trace) => trace.trace_id),
    )
    .where('service', 'eq', service)
    .where('layer', 'eq', 'external')
    .groupBy('target')
    .orderBy('waited_ms', 'DESC')
    .limit(1)
    .execute()
  return target ?? null
}

/** The deploy that made the route wait, if one did */
async function suspectOf(
  { clickhouse, project, deploys, slowMs }: DetectContext,
  { service, route_id }: Route,
  { from, total, slow }: SlowStretch,
  { first: [environment, version], observed_ms }: Awaited<ReturnType<typeof waitsOf>>,
) {
  const suspect = await suspectDeployOf(
    { at: from, version, absentSince: observed_ms },
    deploys.filter((deploy) => deploy.service === service && deploy.environment === environment),
    async (deploy) => {
      const [atFirst] = await requestsOn(clickhouse, project.id, deploy)
        .where('route_id', 'eq', route_id)
        .where('start_time', 'lt', instant(from))
        .select([count('total'), count('slow', waitedAtLeast(slowMs))])
        .execute()
      return {
        atFirst: { count: atFirst!.total, failures: atFirst!.slow },
        since: { count: total, failures: slow },
      }
    },
  )
  // Without versions there is no proof that the first requests were fine. A deploy shows its effect within the hour.
  return suspect && from - suspect.ts < HOUR ? suspect : null
}

async function findingOf(context: DetectContext, window: Window, route: Route, stretches: SlowStretch[]) {
  const [start, end] = [stretches[0]!, stretches.at(-1)!]
  const waits = await waitsOf(context, window, route, stretches)
  if (waits.share < MIN_SHARE) return []

  const [target, suspect] = await Promise.all([
    targetOf(context, route, end),
    suspectOf(context, route, start, waits),
  ])
  const label = target?.target ?? UNKNOWN_TARGET
  const finding: Finding = {
    kind: 'slow_dependency',
    fingerprint: shortHash(['slow_dependency', route.route_id]),
    title: `${routeLabel({ method: route.method, path: route.route })} waits ${ms(waits.typical)} for ${label}`,
    service: route.service,
    routeId: route.route_id,
    evidence: numbered([
      {
        type: 'dependency',
        target: label,
        typicalMs: waits.typical,
        share: waits.share,
        usualMs: waits.others > 0 ? waits.usual : null,
        sampleSize: stretches.reduce((sum, { total }) => sum + total, 0),
      },
      ...(target
        ? [
            {
              type: 'span' as const,
              traceId: target.longest[0],
              spanId: target.longest[1],
              label,
              durationMs: target.longest[2],
            },
          ]
        : []),
      ...(suspect ? [{ type: 'deployment' as const, deploy: suspect }] : []),
    ]),
    suspect,
    firstSeen: start.from,
    lastSeen: end.to,
  }
  return [finding]
}

/** Routes that spend most of their time waiting for an external service, for a few minutes or for the whole period */
export async function detectSlowDependencies(context: DetectContext, window: Window): Promise<Finding[]> {
  const byRoute = Map.groupBy(await minutesOf(context, window), (minute) =>
    [minute.service, minute.route_id].join('\n'),
  )
  const slowRoutes = Array.from(byRoute.values(), (minutes) => ({
    route: minutes[0]!,
    stretches: slowStretches(minutes),
  })).filter(({ stretches }) => stretches.length > 0)
  const findings = await Promise.all(
    slowRoutes.map(({ route, stretches }) => findingOf(context, window, route, stretches)),
  )
  return findings.flat()
}
