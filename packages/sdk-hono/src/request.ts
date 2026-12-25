import { type Context as TraceContext, context, createContextKey } from '@opentelemetry/api'
import {
  NOTABLE_MS,
  RequestSpan,
  safely,
  startStep,
  type StepOptions,
  type Timed,
  traceCall,
} from '@vitthas/sdk'
import { FW, NATIVE } from '@vitthas/semantics'
import { describe, VALIDATOR } from './describe'
import type { Context, Handler, Match, Next, Result, Route } from './hono'
import { traceInput } from './input'
import { type EndFailed, HandlerStep } from './step'

const REQUEST = createContextKey('vitthas.hono.request')

export const currentRequest = () => context.active().getValue(REQUEST) as RequestTrace | undefined

/** A path that matches everything says nothing about the request */
const EVERYTHING = ['*', '/*']

/** One request, from when Hono looks up the functions that it has to pass */
export class RequestTrace implements Timed {
  readonly #method: string
  /** Missing when the app calls itself with `app.request()`, because that is a part of the request it is answering */
  readonly #span: RequestSpan | undefined
  readonly #context: TraceContext
  #matches: Match[] | undefined
  /** Position of the function that has not called the next one */
  #answeredBy: number | undefined
  #hono: Context | undefined
  #step: HandlerStep | undefined
  #failures: EndFailed[] = []
  #done = false

  constructor(request: Request) {
    this.#method = request.method
    this.#span = currentRequest() ? undefined : new RequestSpan(request, NATIVE.hono.request)
    this.#context = (this.#span?.context ?? context.active()).setValue(REQUEST, this)
  }

  run<T>(fn: () => T): T {
    return context.with(this.#context, fn)
  }

  end(error?: unknown, response?: Response) {
    safely(() => {
      this.#done = true
      // Hono finds some mistakes itself, such as a handler that forgot to return its answer, and only leaves them in the context
      const unseen = this.#failures.length > 0 ? undefined : (error ?? this.#hono?.error)
      const route = this.#route
      if (this.#failures.length > 0) this.#endFailed(response)
      this.#span?.end({
        route,
        error: unseen,
        get status() {
          return response?.status
        },
      })
    })
  }

  /** What an error means is decided by `onError`, which may turn any error into a 404. When it answers with a success, the error itself has to say. */
  #endFailed(response: Response | undefined) {
    const status = safely(() => response?.status) ?? 0
    for (const end of this.#failures) end(status >= 400 ? status : undefined)
  }

  #fail(end: EndFailed) {
    if (this.#done) end()
    else this.#failures.push(end)
  }

  /** Replaces every function that this request passes with one that is timed. The router and its routes stay as they are. */
  trace(result: Result): Result {
    // Only the first question to the router is about this request
    if (this.#matches) return result
    const [matches, ...stash] = result
    this.#matches = matches
    return [
      matches.map(([[handler, route], params], position): Match => [
        [this.#timed(handler, this.#stepOf(handler, route, position), position), route],
        params,
      ]),
      ...stash,
    ]
  }

  /**
   * The route that the request was for, such as `/orders/:id`. A guard that rejects it runs before the handler,
   * so the handler is looked up from there. Without one, middleware such as `serveStatic()` on `/files/*` answered.
   */
  get #route() {
    if (this.#answeredBy === undefined || !this.#matches) return undefined
    const [answer, ...behind] = this.#matches.slice(this.#answeredBy).map(([entry]) => entry)
    if (answer![1].method !== 'ALL') return answer![1].path
    const handler = [answer!, ...behind].find(([fn]) => !describe(fn).isMiddleware)
    if (handler) return handler[1].path
    const { path } = answer![1]
    return EVERYTHING.includes(path) ? undefined : path
  }

  /** A validator tells which part of the request it checks only when that part is right, so the name is kept for the next requests */
  nameValidator(target: string) {
    const [[handler]] = this.#matches![this.#answeredBy!]!
    const description = describe(handler)
    if (description.name !== VALIDATOR) return
    description.name = `validate ${target}`
    this.#step?.rename(description.name)
  }

  #stepOf(handler: Handler, { method, path, basePath }: Route, position: number): StepOptions {
    const { name, layer, native, isMiddleware } = describe(handler)
    const attributes = basePath && basePath !== '/' ? { [FW.module]: basePath } : undefined
    // Nothing comes after the last one, so it answers even if it looks like middleware, such as `app.get('/logo.png', serveStatic())`
    const isLast = method !== 'ALL' && position === this.#matches!.length - 1
    if (!isMiddleware || isLast)
      return {
        name: name || `${this.#method} ${path}`,
        layer: 'handler',
        native: NATIVE.hono.handler,
        attributes,
      }
    return {
      attributes,
      name: name || `middleware on ${path}`,
      layer,
      native,
      notableMs: name ? undefined : NOTABLE_MS,
    }
  }

  #timed(handler: Handler, options: StepOptions, position: number): Handler {
    return (hono, next) => {
      safely(() => this.#start(hono, position))
      const step = startStep(options)
      if (!step) return handler(hono, next)
      const { answersErrors } = describe(handler)
      const own = new HandlerStep(options, step, {
        onFail: (end) => this.#fail(end),
        answeredError: () => (answersErrors ? hono.error : undefined),
      })
      this.#step = own
      const passOn: Next = () => {
        // Middleware that calls `next()` twice does not undo the first answer
        if (this.#answeredBy === position) this.#answeredBy = undefined
        return own.next(next)
      }
      return traceCall(own, () => handler(hono, passOn))
    }
  }

  #start(hono: Context, position: number) {
    this.#answeredBy = position
    this.#hono = hono
    traceInput(hono, (target) => currentRequest()?.nameValidator(target))
  }
}
