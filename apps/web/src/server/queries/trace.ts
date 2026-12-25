import { type ClickHouse, instant, quantile, rawAs } from '@vitthas/clickhouse'
import type { Span, TraceDetail } from '@vitthas/contracts'
import { type Database, listDeployments } from '@vitthas/postgres'
import { isLayer } from '@vitthas/semantics'
import { SUMMARY, toSummary } from './requests'

/** The route's median comes from this long before the request, so quiet routes still have something to compare with. */
const BASELINE_MS = 24 * 60 * 60_000

async function spansOf({ query }: ClickHouse, projectId: string, traceId: string): Promise<Span[]> {
  const [spans, exceptions] = await Promise.all([
    query
      .table('spans')
      .select([
        'span_id',
        'parent_span_id',
        'service',
        'framework',
        'name',
        'kind',
        'layer',
        'native',
        rawAs<number, 'micros'>('toUnixTimestamp64Micro(start_time)', 'micros'),
        'duration_ms',
        'self_ms',
        'failed',
        'attributes',
      ])
      .where('project_id', 'eq', projectId)
      .where('trace_id', 'eq', traceId)
      .orderBy('start_time')
      .execute(),
    query
      .table('exceptions')
      .select(['span_id', 'type', 'message', 'stack', 'fingerprint'])
      .where('project_id', 'eq', projectId)
      .where('trace_id', 'eq', traceId)
      .execute(),
  ])
  const start = spans[0]?.micros ?? 0
  const received = new Set(spans.map((span) => span.span_id))
  const errorOf = new Map(exceptions.map(({ span_id, ...error }) => [span_id, error]))
  return spans.map((span) => ({
    id: span.span_id,
    // A parent that never arrived counts as none, so the span doesn't vanish from the timeline
    parentId: received.has(span.parent_span_id) ? span.parent_span_id : null,
    service: span.service,
    framework: span.framework,
    name: span.name,
    layer: isLayer(span.layer) ? span.layer : 'provider',
    native: span.native,
    queued: span.kind === 'consumer' && received.has(span.parent_span_id),
    start: (span.micros - start) / 1000,
    duration: span.duration_ms,
    self: span.self_ms,
    failed: span.failed,
    error: errorOf.get(span.span_id) ?? null,
    attributes: span.attributes,
  }))
}

type Stores = { clickhouse: ClickHouse; postgres: Database }

export async function traceOf(
  { clickhouse, postgres }: Stores,
  projectId: string,
  traceId: string,
): Promise<TraceDetail | null> {
  const [entry] = await clickhouse.query
    .table('requests')
    .select([...SUMMARY])
    .where('project_id', 'eq', projectId)
    .where('trace_id', 'eq', traceId)
    .orderBy('is_root', 'DESC')
    // Sampling can keep a failed job and drop the request that queued it. The page is about what was kept.
    .orderBy('sampled', 'DESC')
    .orderBy('start_time')
    .limit(1)
    .execute()
  if (!entry) return null
  const trace = toSummary(entry)

  const [spans, [baseline]] = await Promise.all([
    spansOf(clickhouse, projectId, traceId),
    clickhouse.query
      .table('requests')
      .select([quantile(0.5, 'duration_ms', 'p50')])
      .where('project_id', 'eq', projectId)
      .where('route_id', 'eq', trace.routeId)
      .where('start_time', 'gte', instant(trace.ts - BASELINE_MS))
      .where('start_time', 'lte', instant(trace.ts))
      .execute(),
  ])
  const services = new Set([trace.service, ...spans.map((span) => span.service)])
  const [deploy] = await listDeployments(postgres, projectId, {
    services: [...services],
    to: trace.ts,
    limit: 1,
  })
  return { trace, spans, deploy: deploy ?? null, routeP50: baseline?.p50 ?? trace.duration }
}
