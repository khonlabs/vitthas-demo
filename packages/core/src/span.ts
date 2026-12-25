import type { Layer } from '@vitthas/semantics'

export type SpanKind = 'internal' | 'server' | 'client' | 'producer' | 'consumer'

/** exception ที่ OpenTelemetry บันทึกเป็น event ใน span ยังไม่ได้แกะ stack */
export type RawException = { type: string; message: string; stacktrace: string }

/** span รูปแบบเดียวที่ทั้งระบบใช้ ไม่ว่าจะมาจาก adapter ไหนหรือส่งเป็น protobuf หรือ JSON */
export type Span = {
  traceId: string
  spanId: string
  parentSpanId: string | null
  name: string
  kind: SpanKind
  /** epoch ms มีทศนิยมถึงระดับไมโครวินาที */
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
