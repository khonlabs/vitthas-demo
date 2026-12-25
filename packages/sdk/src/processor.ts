import { type Span as ApiSpan, type Context, type HrTime, SpanKind, SpanStatusCode } from '@opentelemetry/api'
import { hrTimeToMilliseconds, millisToHrTime } from '@opentelemetry/core'
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace'
import { FW } from '@vitthas/semantics'
import { now } from './clock'
import { recordFailure } from './failure'
import { sanitizeSql, summarizeSql } from './sql'
import { keepEnclosing, NOTABLE_MS, SCOPE } from './step'

/** attribute ที่ instrumentation ส่งออกไปได้ ที่ไม่อยู่ในนี้ถูกตัด เช่น IP, user agent และ query string */
const ALLOWED = new Set([
  'db.namespace',
  'db.operation.name',
  'db.query.text',
  'db.response.status_code',
  'db.system.name',
  'error.type',
  'http.request.method',
  'http.response.status_code',
  'http.route',
  'server.address',
  'server.port',
  'url.full',
  'url.path',
  'url.scheme',
])

/** ส่วนของ path ที่เป็นรหัสหรือกุญแจ เช่น `/bot<token>/sendMessage` */
const VARIABLE_SEGMENT = /^\d+$|^(?=.*\d).{8,}$|^.{32,}$/

const INSTRUMENTATION = '@opentelemetry/instrumentation-'
const NATIVE_CLIENTS: Record<string, string> = {
  http: 'HTTP client',
  undici: 'fetch',
  pg: 'pg client',
}

const instrumentationOf = ({ instrumentationScope: { name } }: ReadableSpan) =>
  name.startsWith(INSTRUMENTATION) ? name.slice(INSTRUMENTATION.length) : undefined

/** ปลายทางภายนอกมักมีกุญแจอยู่ใน URL จึงเหลือแค่โครงของ path คำขอผ่าน proxy อาจได้ที่อยู่ที่อ่านไม่ออก */
function describeUrl(full: string) {
  const url = URL.parse(full)
  if (!url) return undefined
  const path = url.pathname
    .split('/')
    .map((segment) => (VARIABLE_SEGMENT.test(segment) ? ':id' : segment))
    .join('/')
  return { url: url.origin + path, target: url.host + path }
}

function clean(span: Span, client: string) {
  const attributes = span.attributes as Record<string, unknown>
  for (const key of Object.keys(attributes)) if (!ALLOWED.has(key)) delete attributes[key]
  const url = attributes['url.full']
  const sql = attributes['db.query.text']
  if (typeof url === 'string') {
    const described = describeUrl(url)
    if (described) {
      span
        .setAttribute('url.full', described.url)
        .updateName(`${attributes['http.request.method']} ${described.target}`)
    } else delete attributes['url.full']
  }
  if (typeof sql === 'string') {
    const safe = sanitizeSql(sql, String(attributes['db.system.name']))
    span.setAttribute('db.query.text', safe).updateName(summarizeSql(safe))
  }
  span.setAttribute(
    FW.native,
    span.kind === SpanKind.SERVER ? 'HTTP request' : (NATIVE_CLIENTS[client] ?? client),
  )
}

/** instrumentation ของ pg บันทึกแค่ข้อความรวมที่มีรหัสของฐานข้อมูล เช่น `(code: 23505)` */
const PG_CODE = /\(code: (\w+)\)/

function recordInstrumented(span: ApiSpan, error: unknown) {
  if (typeof error !== 'string') return recordFailure(span, error)
  const code = PG_CODE.exec(error)?.[1] ?? 'Error'
  span.setAttributes({ 'db.response.status_code': code, 'error.type': code })
}

/** ข้อความจริงของฐานข้อมูลอยู่ในสถานะของ span */
function recordPgFailure(span: Span) {
  if (span.status.code !== SpanStatusCode.ERROR) return
  span.addEvent('exception', {
    'exception.type': span.attributes['error.type'],
    'exception.message': span.status.message,
  })
}

const setPreciseStart = (span: ReadableSpan) => {
  const [seconds, nanos] = millisToHrTime(now())
  const start = span.startTime as HrTime
  start[0] = seconds
  start[1] = nanos
}

/** ขอการเชื่อมต่อที่ว่างอยู่จาก pool เกิดก่อนทุกคำสั่ง SQL ควรเห็นเฉพาะตอนที่ต้องรอ */
const isIdleConnect = (span: ReadableSpan) =>
  span.name.endsWith('.connect') && hrTimeToMilliseconds(span.duration) < NOTABLE_MS

/** ทำให้ span จาก instrumentation ของ OpenTelemetry มีรูปแบบเดียวกับขั้นตอนของเฟรมเวิร์ก และไม่มีข้อมูลส่วนตัว */
export class CleaningProcessor implements SpanProcessor {
  readonly #next: SpanProcessor

  constructor(next: SpanProcessor) {
    this.#next = next
  }

  onStart(span: Span, parent: Context) {
    if (instrumentationOf(span)) {
      setPreciseStart(span)
      span.recordException = (error) => recordInstrumented(span, error)
    }
    if (span.instrumentationScope.name !== SCOPE) keepEnclosing(parent)
    this.#next.onStart(span, parent)
  }

  onEnding(span: Span) {
    const client = instrumentationOf(span)
    if (client) clean(span, client)
    if (client === 'pg') recordPgFailure(span)
  }

  onEnd(span: ReadableSpan) {
    if (instrumentationOf(span) && isIdleConnect(span)) return
    this.#next.onEnd(span)
  }

  forceFlush() {
    return this.#next.forceFlush()
  }

  shutdown() {
    return this.#next.shutdown()
  }
}
