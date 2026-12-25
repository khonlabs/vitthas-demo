import { count, epochMs, instant, quantile, rawAs } from '@vitthas/clickhouse'
import { REPEATED_QUERY_MIN } from '@vitthas/contracts'
import { routeLabel, shortHash } from '@vitthas/core'
import { suspectDeployOf } from '../suspect-deploy'
import { STATEMENT } from './culprit'
import { type DetectContext, type Finding, numbered, type Window } from './finding'

/** query ที่เร็วมากซ้ำกี่ครั้งก็ยังไม่มีใครรู้สึก */
const MEANINGFUL_MS = 20
/** ครั้งสองครั้งอาจเป็นข้อมูลที่ผิดปกติของผู้ใช้คนเดียว */
const MIN_TRACES = 3

const REPEATED = `count() >= ${REPEATED_QUERY_MIN} AND sum(duration_ms) >= ${MEANINGFUL_MS}`

function selectRepeats({ clickhouse: { query }, projectId }: DetectContext, { from, to }: Window) {
  const queries = () =>
    query
      .table('spans')
      .where('project_id', 'eq', projectId)
      .where('start_time', 'gte', instant(from))
      .where('start_time', 'lt', instant(to))
      .where('layer', 'eq', 'db')
  // ข้อความของ query อยู่ใน attributes ซึ่งอ่านช้า จึงนับก่อนแล้วอ่านเฉพาะขั้นตอนที่เรียกหลายครั้ง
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
      .where('project_id', 'eq', projectId)
      .where('start_time', 'gte', instant(from))
      .where('start_time', 'lt', instant(to))
      // บริการเดียวถูกเรียกหลายครั้งใน trace เดียวได้ query เป็นของคำขอที่กำลังทำงานอยู่ตอนนั้น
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

/** ขั้นตอนที่เรียก query ซ้ำ และคำขอแรกของ route ที่เราเห็นรายละเอียด */
async function callerOf(
  { clickhouse: { query }, projectId }: DetectContext,
  { from, to }: Window,
  { routeId, traceId, spanId }: { routeId: string; traceId: string; spanId: string },
) {
  const [[caller], [observed]] = await Promise.all([
    query
      .table('spans')
      .select(['name', 'duration_ms'])
      .where('project_id', 'eq', projectId)
      .where('trace_id', 'eq', traceId)
      .where('span_id', 'eq', spanId)
      .limit(1)
      .execute(),
    query
      .table('requests')
      .select([epochMs('min(start_time)', 'since')])
      .where('project_id', 'eq', projectId)
      .where('start_time', 'gte', instant(from))
      .where('start_time', 'lt', instant(to))
      .where('route_id', 'eq', routeId)
      .where('sampled', 'eq', true)
      .execute(),
  ])
  return { caller, observedSince: observed?.since ?? to }
}

/** route ที่ส่ง query เดิมซ้ำหลายครั้งในคำขอเดียว ซึ่งควรรวมเป็นครั้งเดียว */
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
      const suspect = suspectDeployOf(
        { at: row.first_ms, version, absentSince: observedSince },
        context.deploys.filter((d) => d.service === row.service && d.environment === environment),
      )
      return {
        kind: 'repeated_query' as const,
        fingerprint: shortHash(['repeated_query', row.route_id, row.statement]),
        title: `${routeLabel({ method: row.method, path: row.route })} ส่ง query เดิมซ้ำราว ${Math.round(row.typical)} ครั้งต่อคำขอ`,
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
