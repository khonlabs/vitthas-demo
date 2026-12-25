import type { AssembledTrace, SamplingDecision, Span } from '@vitthas/core'
import type { ExceptionsRecord, RequestsRecord, SpansRecord } from './schema.generated'

export type TelemetryRows = {
  requests: RequestsRecord[]
  spans: SpansRecord[]
  exceptions: ExceptionsRecord[]
}

const isoMillis = (ms: number) => new Date(ms).toISOString()

/** Date holds only milliseconds, so add the microseconds here */
function isoMicros(ms: number) {
  const whole = Math.floor(ms)
  const micros = Math.floor((ms - whole) * 1000)
  return `${new Date(whole).toISOString().slice(0, -1)}${String(micros).padStart(3, '0')}Z`
}

const serviceOf = (span: Span) => ({
  service: span.service,
  service_version: span.serviceVersion,
  environment: span.environment,
  framework: span.framework,
})

/** Turns an assembled trace into rows. Requests and errors always get rows, spans only for traces that are kept. */
export function toRows(projectId: string, trace: AssembledTrace, sampling: SamplingDecision): TelemetryRows {
  const ids = { project_id: projectId, trace_id: trace.traceId }
  return {
    requests: trace.requests.map((request) => ({
      ...ids,
      ...serviceOf(request.entry),
      span_id: request.entry.spanId,
      start_time: isoMillis(request.entry.startMs),
      duration_ms: request.entry.durationMs,
      is_root: request.isRoot,
      route_id: request.route.id,
      method: request.route.method,
      route: request.route.path,
      status_code: request.statusCode ?? 0,
      failed: request.failed,
      layers: request.layers,
      service_layers: request.serviceLayers,
      fingerprint: request.fingerprint ?? '',
      sampled: sampling.keep,
      sample_reason: sampling.reason ?? '',
    })),
    spans: sampling.keep
      ? trace.spans.map((span) => ({
          ...ids,
          ...serviceOf(span),
          span_id: span.spanId,
          parent_span_id: span.parentSpanId ?? '',
          start_time: isoMicros(span.startMs),
          duration_ms: span.durationMs,
          self_ms: span.selfMs,
          name: span.name,
          kind: span.kind,
          layer: span.layer,
          native: span.native,
          failed: span.failed,
          status_message: span.statusMessage,
          attributes: span.attributes,
        }))
      : [],
    exceptions: trace.exceptions.map((exception) => ({
      ...ids,
      ...serviceOf(exception.span),
      fingerprint: exception.fingerprint,
      time: isoMillis(exception.span.startMs + exception.span.durationMs),
      span_id: exception.span.spanId,
      route_id: exception.route?.id ?? '',
      method: exception.route?.method ?? '',
      route: exception.route?.path ?? '',
      layer: exception.span.layer,
      native: exception.span.native,
      span_name: exception.span.name,
      type: exception.type,
      message: exception.message,
      stack: exception.stack,
    })),
  }
}
