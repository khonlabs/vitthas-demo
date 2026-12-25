import { count, epochMs, instant, isCounted, quantile, rawAs } from '@vitthas/clickhouse'
import { chanceOf, ms, routeLabel, shortHash } from '@vitthas/core'
import { suspectDeployOf } from '../suspect-deploy'
import { type DetectContext, type Finding, numbered, type Window } from './finding'

const HOUR = 60 * 60_000

/** Being slow once or twice can happen at any time */
const MIN_SLOW = 3
/** More than half of the request is spent waiting, so the slowness comes from the dependency */
const MIN_SHARE = 0.5
/** A normal route is no slower than this. When other hours were faster, the real value is used. */
const USUAL_SLOW = 0.1
/** Every route is checked every hour, so chance has to be very unlikely or false alarms become routine */
const MAX_CHANCE = 1e-5
const EXAMPLES = 20
const UNKNOWN_TARGET = 'an external service'

/** Time spent waiting for external services, without the time used by services that also send traces */
const WAIT = "service_layers['external']"

type Hour = Awaited<ReturnType<typeof hoursOf>>[number]

function hoursOf({ clickhouse: { query }, project, slowMs }: DetectContext, { from, to }: Window) {
  const slow = `${WAIT} >= ${Number(slowMs)}`
  return query
    .table('requests')
    .where('project_id', 'eq', project.id)
    .where('start_time', 'gte', instant(from))
    .where('start_time', 'lt', instant(to))
    .where(isCounted(project.healthCheckPaths))
    .select([
      'service',
      'route_id',
      'method',
      'route',
      rawAs<string, 'hour'>('toStartOfHour(start_time)', 'hour'),
      count('total'),
      count('slow', slow),
      quantile(0.5, WAIT, 'wait'),
      rawAs<number, 'share'>(`sum(${WAIT}) / sum(arraySum(mapValues(service_layers)))`, 'share'),
      epochMs('min(start_time)', 'observed_ms'),
      epochMs(`minIf(start_time, ${slow})`, 'first_ms'),
      epochMs(`maxIf(start_time, ${slow})`, 'last_ms'),
      rawAs<[string, string], 'first'>(
        `argMinIf((environment, service_version), start_time, ${slow})`,
        'first',
      ),
    ])
    .groupBy(['service', 'route_id', 'method', 'route', 'hour'])
    .orderBy('observed_ms')
    .execute()
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]

/** The dependency that the latest slow request waited for the longest. Null when sampling kept none. */
async function targetOf(
  { clickhouse: { query }, project, slowMs }: DetectContext,
  { service, route_id, last_ms }: Hour,
) {
  const traces = await query
    .table('requests')
    .select(['trace_id'])
    .where('project_id', 'eq', project.id)
    .where('start_time', 'gte', instant(last_ms - HOUR))
    .where('start_time', 'lte', instant(last_ms))
    .where('route_id', 'eq', route_id)
    .where('sampled', 'eq', true)
    .where((e) => e.raw(`${WAIT} >= ${Number(slowMs)}`))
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

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** Tells unusually slow hours apart from hours that had a slow request by chance */
function slowHoursOf(hours: Hour[]) {
  const [candidates, calm] = [true, false].map((mostlySlow) =>
    hours.filter((hour) => hour.slow >= hour.total / 2 === mostlySlow),
  ) as [Hour[], Hour[]]
  const seen = (sum(calm.map((hour) => hour.slow)) + 1) / (sum(calm.map((hour) => hour.total)) + 1)
  const usual = Math.min(USUAL_SLOW, seen)
  const slow = candidates.filter(
    (hour) =>
      hour.slow >= MIN_SLOW && hour.share >= MIN_SHARE && chanceOf(hour.slow, hour.total, usual) < MAX_CHANCE,
  )
  return { slow, calm }
}

async function findingOf(context: DetectContext, hours: Hour[]): Promise<Finding[]> {
  const { slow, calm } = slowHoursOf(hours)
  const [start, end, first] = [slow[0], slow.at(-1), hours[0]]
  if (!start || !end || !first) return []

  const target = await targetOf(context, end)
  const [environment, version] = start.first
  const suspect = suspectDeployOf(
    { at: start.first_ms, version, absentSince: first.observed_ms },
    context.deploys.filter((d) => d.service === start.service && d.environment === environment),
  )
  // This route has requests every hour. If the deploy were the cause, the first hour would already be slow.
  const blamed = suspect && start.first_ms - suspect.ts < HOUR ? suspect : null

  const typicalMs = median(slow.map((hour) => hour.wait)) ?? 0
  const label = target?.target ?? UNKNOWN_TARGET
  return [
    {
      kind: 'slow_dependency',
      fingerprint: shortHash(['slow_dependency', start.route_id]),
      title: `${routeLabel({ method: start.method, path: start.route })} waits ${ms(typicalMs)} for ${label}`,
      service: start.service,
      routeId: start.route_id,
      evidence: numbered([
        {
          type: 'dependency',
          target: label,
          typicalMs,
          share: median(slow.map((hour) => hour.share)) ?? 0,
          usualMs: median(calm.map((hour) => hour.wait)) ?? null,
          sampleSize: sum(slow.map((hour) => hour.total)),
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
        ...(blamed ? [{ type: 'deployment' as const, deploy: blamed }] : []),
      ]),
      suspect: blamed,
      firstSeen: start.first_ms,
      lastSeen: end.last_ms,
    },
  ]
}

/** Routes that spend most of their time waiting for an external service. Checked hour by hour to catch short outages. */
export async function detectSlowDependencies(context: DetectContext, window: Window): Promise<Finding[]> {
  const byRoute = Map.groupBy(await hoursOf(context, window), (hour) => hour.route_id)
  return (await Promise.all([...byRoute.values()].map((hours) => findingOf(context, hours)))).flat()
}
