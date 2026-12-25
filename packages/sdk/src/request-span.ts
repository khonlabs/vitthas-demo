import {
  type Context,
  context,
  propagation,
  type Span,
  SpanKind,
  SpanStatusCode,
  type TextMapGetter,
  trace,
} from '@opentelemetry/api'
import { getRPCMetadata, type RPCMetadata } from '@opentelemetry/core'
import { FW, SDK_VERSION } from '@vitthas/semantics'
import { now } from './clock'
import { recordFailure } from './failure'
import { getRuntime } from './runtime'
import { keepEnclosing, SCOPE } from './step'

const fromHeaders: TextMapGetter<Headers> = {
  get: (headers, key) => headers.get(key) ?? undefined,
  keys: (headers) => [...headers.keys()],
}

/** A load balancer may send no `Host`, and anyone can send one that is not an address. Frameworks only read the path, so the app answers these too. */
function addressOf(url: string) {
  const address = URL.parse(url)
  if (!address) return { 'url.path': /^(?:\w+:\/\/[^/]*)?([^?#]*)/.exec(url)?.[1] }
  const { protocol, hostname, port, pathname } = address
  return {
    'url.scheme': protocol.slice(0, -1),
    'url.path': pathname,
    'server.address': hostname,
    'server.port': port ? Number(port) : undefined,
  }
}

function startSpan(request: Request, native: string, outer: Context) {
  // An app can call itself, such as with `app.handle()`, from a step that is too fast to be sent on its own
  keepEnclosing(outer)
  return trace.getTracer(SCOPE, SDK_VERSION).startSpan(
    request.method,
    {
      kind: SpanKind.SERVER,
      startTime: now(),
      attributes: {
        [FW.name]: getRuntime()?.framework,
        [FW.layer]: 'request',
        [FW.native]: native,
        'http.request.method': request.method,
        ...addressOf(request.url),
      },
    },
    propagation.extract(outer, request.headers, fromHeaders),
  )
}

export type Answer = {
  route?: string
  /** Only read when it is needed, because a `Response` of `@hono/node-server` is built when someone asks for its status */
  readonly status?: number
  /** An error that belongs to none of the steps */
  error?: unknown
}

/** One HTTP request, for frameworks that take a web `Request` and so are not covered by the instrumentation of `node:http` */
export class RequestSpan {
  /** Steps of the request run in this context */
  readonly context: Context
  readonly #method: string
  /** Missing when the app runs on `node:http`, where the standard instrumentation has opened the span and will end it */
  readonly #own: Span | undefined
  readonly #metadata: RPCMetadata | undefined

  constructor(request: Request, native: string) {
    const outer = context.active()
    this.#method = request.method
    this.#metadata = getRPCMetadata(outer)
    this.#own = this.#metadata ? undefined : startSpan(request, native, outer)
    this.context = this.#own ? trace.setSpan(outer, this.#own) : outer
  }

  end(answer: Answer) {
    const { route, error } = answer
    const span = trace.getSpan(this.context)
    if (span && error !== undefined) recordFailure(span, error)
    if (route && this.#metadata) this.#metadata.route = route
    if (!this.#own) return
    const { status } = answer
    if (route) this.#own.setAttribute('http.route', route).updateName(`${this.#method} ${route}`)
    if (status) this.#own.setAttribute('http.response.status_code', status)
    if ((status ?? 0) >= 500) this.#own.setStatus({ code: SpanStatusCode.ERROR })
    this.#own.end(now())
  }
}
