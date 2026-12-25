export type Attributes = Record<string, string>

export type OtlpEvent = { name: string; attributes: Attributes }

/** Decoded OTLP data, the same shape from protobuf and JSON */
export type OtlpSpan = {
  traceId: string
  spanId: string
  parentSpanId: string
  name: string
  kind: number
  startNano: bigint
  endNano: bigint
  attributes: Attributes
  statusCode: number
  statusMessage: string
  events: OtlpEvent[]
}

export type OtlpResourceSpans = { resource: Attributes; spans: OtlpSpan[] }
