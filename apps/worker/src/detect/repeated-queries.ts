import { count, epochMs, instant, isCounted, quantile, rawAs } from '@vitthas/clickhouse'
import { type Deploy, REPEATED_QUERY_MIN } from '@vitthas/contracts'
import { routeLabel, shortHash } from '@vitthas/core'
import { requestsOn, type Shares, suspectDeployOf } from '../suspect-deploy'
import { STATEMENT } from './culprit'
import { type DetectContext, type Finding, numbered, type Window } from './finding'

/** Nobody notices a very fast query, however often it repeats */
const MEANINGFUL_MS = 20
/** Once or twice may be unusual data of a single user */
const MIN_TRACES = 3

const REPEATED = `count() >= ${REPEATED_QUERY_MIN} AND sum(duration_ms) >= ${MEANINGFUL_MS}`

function selectRepeats({ clickhouse: { query }, project }: DetectContext, { from, to }: Window) {
  const queries = () =>
    query
      .table('spans')
      .where('project_id', 'eq', project.id)
      .where('start_time', 'gte', instant(from))
      .where('start_time', 'lt', instant(to))
      .where('layer', 'eq', 'db')
  // The query text is in the attributes, which are slow to read. Count first, then read only steps called many times.
  const busy = queries()
    .select(['trace_id', 'parent_span_id'])
    .groupBy(['trace_id', 'parent_span_id'])
    .havingRaw(REPEATED)
  const repeats = queries()
    .withCTE('busy', busy)
    .innerJoin('busy', [
      ['trace_id', 'busy.trace_id'],
      ['parent_span_id', 'busy.parent_span_id'],
    ])
    .select([
      'trace_id',
      'parent_span_id',
      'service',
      rawAs<string, 'statement'>(STATEMENT, 'statement'),
      count('times'),
      rawAs<number, 'total_ms'>('sum(duration_ms)', 'total_ms'),
      epochMs('toDateTime64(min(start_time), 3)', 'started_ms'),
    ])
    .groupBy(['trace_id', 'parent_span_id', 'service', 'statement'])
    .havingRaw(`statement != '' AND ${REPEATED}`)

  return (
    query
      .table('requests')
      .withCTE('repeats', repeats)
      .innerJoin('repeats', [
        ['trace_id', 'repeats.trace_id'],
        ['service', 'repeats.service'],
      ])
      .where('project_id', 'eq', project.id)
      .where('start_time', 'gte', instant(from))
      .where('start_time', 'lt', instant(to))
      .where(isCounted(project.healthCheckPaths))
      // One service can be called several times in a trace. A query belongs to the request running at that moment.
      .where((e) => e.raw('started_ms - toUnixTimestamp64Milli(start_time) BETWEEN 0 AND duration_ms'))
      .select([
        'service',
        'route_id',
        'method',
        'route',
        rawAs<string, 'statement'>('repeats.statement', 'statement'),
        count('traces'),
        quantile(0.5, 'times', 'typical'),
        epochMs('min(start_time)', 'first_ms'),
        epochMs('max(start_time)', 'last_ms'),
        rawAs<[string, string], 'first'>('argMin((environment, service_version), start_time)', 'first'),
        rawAs<[string, string, number, number], 'latest'>(
          'argMax((requests.trace_id, repeats.parent_span_id, times, total_ms), start_time)',
          'latest',
        ),
      ])
      .groupBy(['service', 'route_id', 'method', 'route', 'statement'])
      .havingRaw(`traces >= ${MIN_TRACES}`)
  )
}

type Repeats = Awaited<ReturnType<ReturnType<typeof selectRepeats>['execute']>>[number]

/** The step that repeats the query, and the first request of the route that we have details for */
async function callerOf(
  { clickhouse: { query }, project }: DetectContext,
  { from, to }: Window,
  { routeId, traceId, spanId }: { routeId: string; traceId: string; spanId: string },
) {
  const [[caller], [observed]] = await Promise.all([
    query
      .table('spans')
      .select(['name', 'duration_ms'])
      .where('project_id', 'eq', project.id)
      .where('trace_id', 'eq', traceId)
      .where('span_id', 'eq', spanId)
      .limit(1)
      .execute(),
    query
      .table('requests')
      .select([epochMs('min(start_time)', 'since')])
      .where('project_id', 'eq', project.id)
      .where('start_time', 'gte', instant(from))
      .where('start_time', 'lt', instant(to))
      .where('route_id', 'eq', routeId)
      .where('sampled', 'eq', true)
      .execute(),
  ])
  return { caller, observedSince: observed?.since ?? to }
}

/** How many kept requests of the route repeated the query on the new version, before it was first seen and from then on */
async function sharesOf(
  { clickhouse, project }: DetectContext,
  { to }: Window,
  { route_id, traces, first_ms }: Repeats,
  deploy: Deploy,
): Promise<Shares> {
  const startedAt = 'toUnixTimestamp64Milli(start_time)'
  const [kept] = await requestsOn(clickhouse, project.id, deploy)
    .where('route_id', 'eq', route_id)
    .where('sampled', 'eq', true)
    .where('start_time', 'lt', instant(to))
    .select([count('at_first', `${startedAt} < ${first_ms}`), count('since', `${startedAt} >= ${first_ms}`)])
    .execute()
  const { at_first, since } = kept!
  return {
    atFirst: { count: at_first, failures: 0 },
    // Another version may run at the same time and repeat the query too
    since: { count: since, failures: Math.min(traces, since) },
  }
}

/** Routes that send the same query many times in one request, which should be a single query */
export async function detectRepeatedQueries(context: DetectContext, window: Window): Promise<Finding[]> {
  const rows = await selectRepeats(context, window).execute()
  return Promise.all(
    rows.map(async (row) => {
      const [traceId, spanId, times, totalMs] = row.latest
      const [environment, version] = row.first
      const { caller, observedSince } = await callerOf(context, window, {
        routeId: row.route_id,
        traceId,
        spanId,
      })
      const suspect = await suspectDeployOf(
        { at: row.first_ms, version, absentSince: observedSince },
        context.deploys.filter((d) => d.service === row.service && d.environment === environment),
        (deploy) => sharesOf(context, window, row, deploy),
      )
      return {
        kind: 'repeated_query' as const,
        fingerprint: shortHash(['repeated_query', row.route_id, row.statement]),
        title: `${routeLabel({ method: row.method, path: row.route })} runs the same query about ${Math.round(row.typical)} times per request`,
        service: row.service,
        routeId: row.route_id,
        evidence: numbered([
          { type: 'repeated_query', traceId, statement: row.statement, count: times, totalMs },
          ...(caller
            ? [{ type: 'span' as const, traceId, spanId, label: caller.name, durationMs: caller.duration_ms }]
            : []),
          ...(suspect ? [{ type: 'deployment' as const, deploy: suspect }] : []),
        ]),
        suspect,
        firstSeen: row.first_ms,
        lastSeen: row.last_ms,
      }
    }),
  )
}
