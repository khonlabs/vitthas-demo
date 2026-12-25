import { FW } from '@vitthas/semantics'
import { type SimSpan, type SimTrace, versionAt } from './generate'
import type { Failure, Scenario } from './scenario'

const KIND = { internal: 1, server: 2, client: 3, consumer: 5 } as const
const STATUS_ERROR = 2

const attributesOf = (values: Record<string, string | number>) =>
  Object.entries(values).map(([key, value]) => ({
    key,
    value: typeof value === 'number' ? { intValue: String(value) } : { stringValue: value },
  }))

const nano = (ms: number) => String(BigInt(Math.round(ms * 1000)) * 1000n)

function kindOf({ node }: SimSpan) {
  if (node.layer === 'request') return KIND.server
  if (node.layer === 'job') return KIND.consumer
  if (node.layer === 'db' || node.layer === 'external') return KIND.client
  return KIND.internal
}

const renderStack = ({ type, message, stack }: Failure) =>
  [`${type}: ${message}`, ...stack.map((f) => `    at ${f.fn} (${f.file}:${f.line}:1)`)].join('\n')

/** จุดที่บริการรับคำขอมี HTTP attribute ตาม semantic conventions เหมือนที่ SDK จริงส่ง */
function entryAttributes(span: SimSpan, trace: SimTrace): Record<string, string | number> {
  if (span.node.layer === 'job') return { 'messaging.destination.name': trace.route.path }
  if (span.node.layer !== 'request') return {}
  const [method = 'GET', route = '/'] = span.node.name.split(' ')
  const status = span.parentId === null ? trace.status : span.failed ? 500 : 200
  return { 'http.request.method': method, 'http.route': route, 'http.response.status_code': status }
}

/** คำขอที่จัดการข้อผิดพลาดแล้วตอบสำเร็จไม่ถือว่าล้มเหลว */
const isFailed = (span: SimSpan, trace: SimTrace) =>
  span.failed && !(span.parentId === null && trace.status < 500)

const toOtlpSpan = (span: SimSpan, trace: SimTrace, shift: number) => ({
  traceId: trace.id,
  spanId: span.id,
  parentSpanId: span.parentId ?? undefined,
  name: span.node.name,
  kind: kindOf(span),
  startTimeUnixNano: nano(span.start + shift),
  endTimeUnixNano: nano(span.start + span.duration + shift),
  attributes: attributesOf({
    [FW.name]: span.node.framework,
    [FW.layer]: span.node.layer,
    [FW.native]: span.node.native,
    ...entryAttributes(span, trace),
    ...span.node.attributes,
  }),
  status: isFailed(span, trace) ? { code: STATUS_ERROR } : {},
  events: span.node.error
    ? [
        {
          name: 'exception',
          timeUnixNano: nano(span.start + span.duration + shift),
          attributes: attributesOf({
            'exception.type': span.node.error.type,
            'exception.message': span.node.error.message,
            'exception.stacktrace': renderStack(span.node.error),
          }),
        },
      ]
    : [],
})

/** ExportTraceServiceRequest แบบ JSON แยก resource ตามบริการและเวอร์ชัน shift เลื่อนเวลาในสถานการณ์มาเป็นเวลาจริง */
export function toOtlp(scenario: Scenario, traces: SimTrace[], shift: number) {
  const resources = new Map<string, { service: string; version: string; spans: object[] }>()
  for (const trace of traces) {
    for (const span of trace.spans) {
      const { service } = span.node
      const version = versionAt(scenario, service, span.start)
      const key = `${service}@${version}`
      const group = resources.get(key) ?? { service, version, spans: [] }
      group.spans.push(toOtlpSpan(span, trace, shift))
      resources.set(key, group)
    }
  }
  return {
    resourceSpans: [...resources.values()].map(({ service, version, spans }) => ({
      resource: { attributes: attributesOf({ 'service.name': service, 'service.version': version }) },
      scopeSpans: [{ scope: { name: '@vitthas/simulator' }, spans }],
    })),
  }
}
