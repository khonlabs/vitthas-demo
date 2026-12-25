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
import { getRuntime, now, safely, SCOPE, startStep, type Step, type StepOptions } from '@vitthas/sdk'
import { FW, NATIVE, SDK_VERSION } from '@vitthas/semantics'
import { StreamGuard } from './stream'

/**
 * Elysia says when each step starts and ends but does not let us wrap the call, so `context.with` cannot change the context of that phase.
 * The whole request therefore uses one context that points at the open step, and database queries made meanwhile go under that step.
 * This works because Elysia always opens one step at a time.
 */
export class RequestCursor implements Context {
  readonly #request: Context
  #step: Step | undefined

  constructor(request: Context) {
    this.#request = request
  }

  get #current() {
    return this.#step?.context ?? this.#request
  }

  getValue(key: symbol) {
    return this.#current.getValue(key)
  }

  setValue(key: symbol, value: unknown) {
    return this.#current.setValue(key, value)
  }

  deleteValue(key: symbol) {
    return this.#current.deleteValue(key)
  }

  /** Elysia does not report the end of a step that answers the request itself, so the next step closes it */
  enter(options: StepOptions) {
    this.leave()
    this.#step = startStep(options)
  }

  leave(error?: unknown) {
    this.#step?.end(error)
    this.discard()
  }

  /** A step that was opened but never really happened. A span that never ends is never sent. */
  discard() {
    this.#step = undefined
  }
}

const fromHeaders: TextMapGetter<Headers> = {
  get: (headers, key) => headers.get(key) ?? undefined,
  keys: (headers) => [...headers.keys()],
}

/** A load balancer may send no `Host`, and anyone can send one that is not an address. Elysia only reads the path, so the app answers these too. */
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

function startRequestSpan(request: Request) {
  return trace.getTracer(SCOPE, SDK_VERSION).startSpan(
    request.method,
    {
      kind: SpanKind.SERVER,
      startTime: now(),
      attributes: {
        [FW.name]: getRuntime()?.framework,
        [FW.layer]: 'request',
        [FW.native]: NATIVE.elysia.request,
        'http.request.method': request.method,
        ...addressOf(request.url),
      },
    },
    propagation.extract(context.active(), request.headers, fromHeaders),
  )
}

/** Parts of the Elysia context. The route and the error are known only after the request has started. */
type Observed = {
  route?: string
  error?: unknown
  response?: unknown
  set?: { status?: number | string; headers: Record<string, unknown> }
}

/** One request, from when Elysia receives it until the answer is sent */
export class RequestTrace {
  readonly cursor: RequestCursor
  readonly stream = new StreamGuard()
  /** Missing when the app runs on `node:http`, where the standard instrumentation has already opened the request span */
  readonly #span: Span | undefined
  readonly #metadata: RPCMetadata | undefined
  readonly method: string
  #elysia: Observed = {}

  constructor(request: Request) {
    const outer = context.active()
    this.method = request.method
    this.#metadata = getRPCMetadata(outer)
    this.#span = this.#metadata ? undefined : startRequestSpan(request)
    this.cursor = new RequestCursor(this.#span ? trace.setSpan(outer, this.#span) : outer)
  }

  observe(elysia: Observed) {
    this.#elysia = elysia
  }

  /** Elysia writes an error in another format once it has seen an answer, which it does not without hooks or `.trace()` */
  forgetAnswer() {
    this.#elysia.response = undefined
  }

  /**
   * `@elysiajs/node` sends a `ReadableStream` as events, which `EventSource` in a browser insists on.
   * But with `.trace()` on, it sends one as text if no hook has set a header.
   */
  keepStreamType(answer: unknown) {
    const { set } = this.#elysia
    if (!(answer instanceof ReadableStream) || set?.status !== 200) return
    if (Object.keys(set.headers).length === 0)
      set.headers['content-type'] = 'text/event-stream; charset=utf-8'
  }

  get route() {
    return this.#elysia.route
  }

  run<T>(handle: () => T): T {
    try {
      const response = context.with(this.cursor, handle)
      if (!(response instanceof Promise)) {
        this.#end(response)
        return response
      }
      return response.then(
        (value) => {
          this.#end(value)
          return value
        },
        (error) => this.#fail(error),
      ) as T
    } catch (error) {
      return this.#fail(error)
    }
  }

  #end(response: unknown) {
    safely(() => this.#close(response))
  }

  #close(response: unknown) {
    const { route, error } = this.#elysia
    // The step still open is the one that answered the request, or an `onRequest` that threw, which Elysia does not report through trace
    this.cursor.leave(error instanceof Error ? error : undefined)
    if (route && this.#metadata) this.#metadata.route = route
    if (!this.#span) return
    if (route) this.#span.setAttribute('http.route', route).updateName(`${this.method} ${route}`)
    if (response instanceof Response) {
      this.#span.setAttribute('http.response.status_code', response.status)
      if (response.status >= 500) this.#span.setStatus({ code: SpanStatusCode.ERROR })
    }
    this.#span.end(now())
  }

  #fail(error: unknown): never {
    this.cursor.leave(error)
    this.#span?.setStatus({ code: SpanStatusCode.ERROR })
    this.#span?.end(now())
    throw error
  }
}
