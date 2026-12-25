import { type Context, type HrTime, type Span as ApiSpan, SpanKind, SpanStatusCode } from '@opentelemetry/api'
import { hrTimeToMilliseconds, millisToHrTime } from '@opentelemetry/core'
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace'
import { FW } from '@vitthas/semantics'
import { now } from './clock'
import { recordFailure } from './failure'
import { safely } from './safely'
import { sanitizeSql, summarizeSql } from './sql'
import { keepEnclosing, NOTABLE_MS, SCOPE } from './step'

/** Attributes that instrumentation may send. Everything else is dropped, such as IP, user agent and query string. */
const ALLOWED = new Set([
  'db.namespace',
  'db.operation.name',
  'db.query.text',
  'db.response.status_code',
  'db.system.name',
  'error.type',
  'graphql.operation.name',
  'graphql.operation.type',
  'http.request.method',
  'http.response.status_code',
  'http.route',
  'server.address',
  'server.port',
  'url.full',
  'url.path',
  'url.scheme',
])

/** Parts of a path that are ids or keys, such as `/bot<token>/sendMessage` */
const VARIABLE_SEGMENT = /^\d+$|^(?=.*\d).{8,}$|^.{32,}$/

const INSTRUMENTATION = '@opentelemetry/instrumentation-'
const NATIVE_CLIENTS: Record<string, string> = {
  http: 'HTTP client',
  undici: 'fetch',
  pg: 'pg client',
}

const instrumentationOf = ({ instrumentationScope: { name } }: ReadableSpan) =>
  name.startsWith(INSTRUMENTATION) ? name.slice(INSTRUMENTATION.length) : undefined

/** URLs of external services often contain keys, so only the shape of the path is kept. Requests through a proxy can have an unreadable address. */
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
  const { 'url.full': url, 'db.query.text': sql } = attributes
  // Out first, so an address or a query that cannot be cleaned is not sent as it is
  delete attributes['url.full']
  delete attributes['db.query.text']
  if (typeof url === 'string') {
    const described = describeUrl(url)
    if (described) {
      span
        .setAttribute('url.full', described.url)
        .updateName(`${String(attributes['http.request.method'])} ${described.target}`)
    }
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

/** The pg instrumentation records only a combined message with the database code, such as `(code: 23505)` */
const PG_CODE = /\(code: (\w+)\)/

function recordInstrumented(span: ApiSpan, error: unknown) {
  if (typeof error !== 'string') return recordFailure(span, error)
  const code = PG_CODE.exec(error)?.[1] ?? 'Error'
  span.setAttributes({ 'db.response.status_code': code, 'error.type': code })
}

/** The real database message is in the span status */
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

/** Asking the pool for a free connection happens before every query. It should show only when there was a wait. */
const isIdleConnect = (span: ReadableSpan) =>
  span.name.endsWith('.connect') && hrTimeToMilliseconds(span.duration) < NOTABLE_MS

/** Gives spans from OpenTelemetry instrumentation the same shape as framework steps, without personal data */
export class CleaningProcessor implements SpanProcessor {
  readonly #next: SpanProcessor

  constructor(next: SpanProcessor) {
    this.#next = next
  }

  onStart(span: Span, parent: Context) {
    if (instrumentationOf(span)) {
      setPreciseStart(span)
      span.recordException = (error) => safely(() => recordInstrumented(span, error))
    }
    if (span.instrumentationScope.name !== SCOPE) keepEnclosing(parent)
    this.#next.onStart(span, parent)
  }

  onEnding(span: Span) {
    const client = instrumentationOf(span)
    if (!client) return
    safely(() => clean(span, client))
    if (client === 'pg') safely(() => recordPgFailure(span))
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
