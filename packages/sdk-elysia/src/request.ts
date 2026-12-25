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
import { getRuntime, now, SCOPE, startStep, type Step, type StepOptions } from '@vitthas/sdk'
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

function startRequestSpan(request: Request) {
  const { protocol, hostname, port, pathname } = new URL(request.url)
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
        'url.scheme': protocol.slice(0, -1),
        'url.path': pathname,
        'server.address': hostname,
        'server.port': port ? Number(port) : undefined,
      },
    },
    propagation.extract(context.active(), request.headers, fromHeaders),
  )
}

/** One request, from when Elysia receives it until the answer is sent */
export class RequestTrace {
  readonly cursor: RequestCursor
  readonly stream = new StreamGuard()
  /** Missing when the app runs on `node:http`, where the standard instrumentation has already opened the request span */
  readonly #span: Span | undefined
  readonly #metadata: RPCMetadata | undefined
  readonly #method: string
  /** The Elysia context has the route and error, which are known only after the request has started */
  #elysia: { route?: string; error?: unknown } = {}

  constructor(request: Request) {
    const outer = context.active()
    this.#method = request.method
    this.#metadata = getRPCMetadata(outer)
    this.#span = this.#metadata ? undefined : startRequestSpan(request)
    this.cursor = new RequestCursor(this.#span ? trace.setSpan(outer, this.#span) : outer)
  }

  observe(elysia: { route?: string; error?: unknown }) {
    this.#elysia = elysia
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
    const { route, error } = this.#elysia
    // The step still open is the one that answered the request, or an `onRequest` that threw, which Elysia does not report through trace
    this.cursor.leave(error instanceof Error ? error : undefined)
    if (route && this.#metadata) this.#metadata.route = route
    if (!this.#span) return
    if (route) this.#span.setAttribute('http.route', route).updateName(`${this.#method} ${route}`)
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
