import { inferFramework, inferLayer, type RawException, type Span, type SpanKind } from '@vitthas/core'
import { FW } from '@vitthas/semantics'
import type { Attributes, OtlpEvent, OtlpResourceSpans, OtlpSpan } from './message'
import { stableName } from './semconv'

/** ค่าตาม enum SpanKind และ StatusCode ของ OTLP */
const KINDS: SpanKind[] = ['internal', 'internal', 'server', 'client', 'producer', 'consumer']
const STATUS_ERROR = 2

const TRACE_ID = /^(?!0{32})[0-9a-f]{32}$/
const SPAN_ID = /^(?!0{16})[0-9a-f]{16}$/

/** attribute ยาวกว่านี้มักเป็น payload ที่ติดมาโดยไม่ตั้งใจ */
const MAX_VALUE = 8_192
const MAX_STACK = 32_768
const MAX_ATTRIBUTES = 128

const HOUR = 3_600_000
/** ช่วงเวลาที่รับ นาฬิกาที่เพี้ยนมากจะสร้าง partition ใหม่ใน ClickHouse ไม่จบสิ้น */
const MAX_AGE = 7 * 24 * HOUR
const MAX_AHEAD = HOUR

const nanoToMs = (nano: bigint) => Number(nano / 1000n) / 1000

const cleanAttributes = (attributes: Attributes): Attributes =>
  Object.fromEntries(
    Object.entries(attributes)
      .slice(0, MAX_ATTRIBUTES)
      .map(([key, value]) => [stableName(key), value.slice(0, MAX_VALUE)]),
  )

const exceptionsOf = (events: OtlpEvent[]): RawException[] =>
  events
    .filter((event) => event.name === 'exception')
    .map(({ attributes: a }) => ({
      type: a['exception.type'] || 'Error',
      message: (a['exception.message'] ?? '').slice(0, MAX_VALUE),
      stacktrace: (a['exception.stacktrace'] ?? '').slice(0, MAX_STACK),
    }))

function normalizeSpan(resource: Attributes, span: OtlpSpan, now: number): Span | null {
  const startMs = nanoToMs(span.startNano)
  const valid =
    TRACE_ID.test(span.traceId) &&
    SPAN_ID.test(span.spanId) &&
    span.endNano >= span.startNano &&
    startMs > now - MAX_AGE &&
    startMs < now + MAX_AHEAD
  if (!valid) return null
  const kind = KINDS[span.kind] ?? 'internal'
  const attributes = cleanAttributes(span.attributes)
  return {
    traceId: span.traceId,
    spanId: span.spanId,
    parentSpanId: SPAN_ID.test(span.parentSpanId) ? span.parentSpanId : null,
    name: span.name.slice(0, MAX_VALUE),
    kind,
    startMs,
    durationMs: nanoToMs(span.endNano - span.startNano),
    service: resource['service.name'] || 'unknown_service',
    serviceVersion: resource['service.version'] ?? '',
    environment: resource['deployment.environment.name'] || resource['deployment.environment'] || 'default',
    framework: inferFramework(attributes) || resource[FW.name] || '',
    layer: inferLayer(kind, attributes),
    native: attributes[FW.native] ?? '',
    failed: span.statusCode === STATUS_ERROR,
    statusMessage: span.statusMessage.slice(0, MAX_VALUE),
    attributes,
    exceptions: exceptionsOf(span.events),
  }
}

/** แปลงเป็น Span ของระบบ span ที่ใช้ไม่ได้ถูกข้ามและนับไว้บอกผู้ส่ง ไม่ทิ้งทั้งชุด */
export function normalizeTraces(resourceSpans: OtlpResourceSpans[], now = Date.now()) {
  const spans: Span[] = []
  let rejected = 0
  for (const { resource, spans: received } of resourceSpans) {
    for (const raw of received) {
      const span = normalizeSpan(resource, raw, now)
      if (span) spans.push(span)
      else rejected++
    }
  }
  return { spans, rejected }
}
