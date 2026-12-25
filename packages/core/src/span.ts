import type { Layer } from '@vitthas/semantics'

export type SpanKind = 'internal' | 'server' | 'client' | 'producer' | 'consumer'

/** An exception that OpenTelemetry recorded as a span event. The stack is not parsed yet. */
export type RawException = { type: string; message: string; stacktrace: string }

/** The one span shape used by the whole system, whichever adapter it came from and whether it was sent as protobuf or JSON */
export type Span = {
  traceId: string
  spanId: string
  parentSpanId: string | null
  name: string
  kind: SpanKind
  /** epoch ms with decimals down to microseconds */
  startMs: number
  durationMs: number
  service: string
  serviceVersion: string
  environment: string
  framework: string
  layer: Layer
  native: string
  failed: boolean
  statusMessage: string
  attributes: Record<string, string>
  exceptions: RawException[]
}
