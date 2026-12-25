import { type Context, context, createContextKey } from '@opentelemetry/api'
import {
  chain,
  endWhenSettled,
  NOTABLE_MS,
  now,
  RequestSpan,
  safely,
  startStep,
  type Step,
  type StepOptions,
} from '@vitthas/sdk'
import { FW, NATIVE } from '@vitthas/semantics'
import {
  ElysiaCustomStatusResponse,
  InvalidCookieSignature,
  NotFoundError,
  ParseError,
  ValidationError,
} from 'elysia'
import type { Route } from './app'
import { answerMismatch, invalidField } from './invalid'
import { checksOf } from './routes'

const REQUEST = createContextKey('vitthas.elysia.request')

/** The request that the running code belongs to */
export const currentRequest = () => context.active().getValue(REQUEST) as RequestTrace | undefined

/**
 * Between two functions of the app, Elysia works on its own, such as when it checks a schema. We cannot wrap that work,
 * so the request has one context that points at the step that is open meanwhile, and queries of an async schema go under it.
 */
class RequestCursor implements Context {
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

  enter(options: StepOptions) {
    this.#step = startStep(options)
  }

  /** Returns the step that was open, for the caller to end */
  leave() {
    const step = this.#step
    this.#step = undefined
    return step
  }
}

export const isStatus = (value: unknown) => value instanceof ElysiaCustomStatusResponse

/** `return status(403)` rejects the caller just like `throw status(403)`, and a returned Error is answered as one that was thrown */
function rejectionOf(answer: unknown) {
  if (answer instanceof ElysiaCustomStatusResponse) return Number(answer.code) >= 400 ? answer : undefined
  return answer instanceof Error ? answer : undefined
}

/** One call of a function of the app */
export type Call = {
  step: StepOptions
  route?: Route
  /** Elysia reads the body only when this is over */
  isBeforeBody?: boolean
  /** Whether Elysia turns this value into the answer, and skips the functions left before it */
  answers?: (value: unknown) => boolean
  /** What Elysia makes of an error from this function */
  rejects?: (error: unknown) => unknown
  /** Looks at what the function returned before its step ends */
  returned?: (value: unknown, step: Step) => void
}

/** One request, from when Elysia receives it until it has the answer */
export class RequestTrace {
  readonly #request: Request
  readonly #span: RequestSpan
  readonly #cursor: RequestCursor
  readonly #findRoute: (request: Request) => Route | undefined
  #route: Route | undefined
  /** Since when no function of the app runs, so what takes time now is Elysia */
  #idleSince = now()
  #hasBody = false
  #isAnswered = false
  /** The error that a step already has. Elysia hands the same one to every error hook. */
  #recorded: unknown
  #mismatch: Error | undefined
  /** Ends the steps that failed. What an error means is decided by `onError`, which may turn any error into a 404. */
  #failures: ((answeredWith?: number) => void)[] = []
  #isDone = false

  constructor(request: Request, findRoute: (request: Request) => Route | undefined) {
    this.#request = request
    this.#findRoute = findRoute
    this.#span = new RequestSpan(request, NATIVE.elysia.request)
    this.#cursor = new RequestCursor(this.#span.context.setValue(REQUEST, this))
  }

  isFor(request: Request) {
    return this.#request === request
  }

  nameOf({ method, path }: Route) {
    return `${method === 'WS' ? method : this.#request.method} ${path}`
  }

  run<T>(handle: () => T): T {
    const end = (error: unknown, response?: unknown) => safely(() => this.#end(error, response))
    return context.with(this.#cursor, () => {
      try {
        const response = handle()
        if (!(response instanceof Promise)) {
          end(undefined, response)
          return response
        }
        const answered = (value: unknown) => {
          end(undefined, value)
          return value
        }
        return chain(response, answered, end) as T
      } catch (error) {
        end(error)
        throw error
      }
    })
  }

  /** Runs a function of the app in a step of its own */
  call(call: Call, run: () => unknown, elysia?: { body?: unknown }): unknown {
    const step = safely(() => {
      this.#arrive(call, elysia)
      return startStep(call.step)
    })
    if (!step) return run()
    const end = (error: unknown, value?: unknown) => safely(() => this.#leave(call, step, error, value))
    let answer: unknown
    try {
      answer = step.run(run)
    } catch (error) {
      end(error)
      throw error
    }
    return endWhenSettled(step, answer, end)
  }

  /** Elysia is done with the hooks that change the input, and checks it next */
  check(route: Route, elysia: { body?: unknown }) {
    this.#arrive({ route }, elysia)
    const { input } = checksOf(route)
    if (input) this.#cursor.enter({ ...input, layer: 'pipe' })
    this.#idleSince = now()
  }

  /** Only the order of the functions tells what Elysia did in between */
  #arrive({ route, isBeforeBody }: Pick<Call, 'route' | 'isBeforeBody'>, elysia?: { body?: unknown }) {
    this.#route ??= route
    this.#cursor.leave()?.end()
    if (isBeforeBody || this.#hasBody || elysia?.body === undefined) return
    this.#hasBody = true
    this.#recordOwnWork('parse body', 'onParse')
  }

  #leave({ answers, rejects, returned }: Call, step: Step, error: unknown, value: unknown) {
    this.#idleSince = now()
    if (error === undefined) {
      returned?.(value, step)
      if (answers?.(value)) this.#isAnswered = true
    }
    const failure = error ?? rejectionOf(value)
    if (failure === undefined) return step.end(undefined, this.#idleSince)
    this.#recorded = failure
    this.#fail(step, error !== undefined && rejects ? rejects(error) : failure)
  }

  /** Waits for the answer, but keeps the time that the step ended */
  #fail(step: Step, error: unknown) {
    const endedAt = now()
    const end = (answeredWith?: number) => step.end(error, endedAt, answeredWith)
    if (this.#isDone) end()
    else this.#failures.push(end)
  }

  /** Work that Elysia did since the last function of the app. Only slow work is worth a step. */
  #recordOwnWork(name: string, native: string) {
    if (now() - this.#idleSince < NOTABLE_MS) return
    startStep({ name, layer: 'pipe', native, startedAt: this.#idleSince })?.end()
  }

  /** An error reached Elysia. When no function of the app threw it, the work of Elysia between them did. */
  failed(error: unknown) {
    if (error === undefined || error instanceof NotFoundError || error === this.#recorded) return
    // The error of a parser that the app wrote arrives inside another one
    if (error instanceof ParseError && error.cause !== undefined && error.cause === this.#recorded) return
    this.#recorded = error
    const step =
      this.#cursor.leave() ??
      startStep({ ...this.#ownWork(error), layer: 'pipe', startedAt: this.#idleSince })
    const invalid = invalidField(error)
    if (invalid) step?.describe({ attributes: { [FW.invalid]: invalid } })
    this.#mismatch = answerMismatch(error)
    // This one is a mistake of the app, whatever the answer says
    if (this.#mismatch) step?.end(this.#mismatch)
    else if (step) this.#fail(step, error)
    this.#idleSince = now()
  }

  #ownWork(error: unknown) {
    if (error instanceof ParseError) return { name: 'parse body', native: 'onParse' }
    if (error instanceof ValidationError)
      return { name: `validate ${error.type}`, native: NATIVE.elysia.pipe }
    if (error instanceof InvalidCookieSignature) return { name: 'verify cookies', native: 'cookie' }
    return this.#isAnswered
      ? { name: 'serialize response', native: 'mapResponse' }
      : { name: 'read request', native: 'context' }
  }

  #end(error: unknown, response: unknown) {
    this.#cursor.leave()?.end()
    this.#route ??= this.#findRoute(this.#request)
    if (this.#recorded === undefined && error === undefined) this.#recordAnswer()
    const status = this.#statusOf(response)
    this.#isDone = true
    // An answer that says all is well does not tell what the error was, so the error itself has to
    for (const end of this.#failures) end((status ?? 0) >= 400 ? status : undefined)
    this.#span.end({ route: this.#route?.path, status, error: error ?? this.#mismatch })
  }

  #recordAnswer() {
    if (this.#isAnswered) {
      const isChecked = this.#route && checksOf(this.#route).answer
      return this.#recordOwnWork(
        isChecked ? 'validate and serialize response' : 'serialize response',
        'mapResponse',
      )
    }
    // A constant answer has no function that could tell
    if (!this.#route || typeof this.#route.handler === 'function') return
    startStep({
      name: this.nameOf(this.#route),
      layer: 'handler',
      native: NATIVE.elysia.handler,
      startedAt: this.#idleSince,
    })?.end()
  }

  /** When the connection became a WebSocket, what Elysia returns is an empty answer that nobody gets */
  #statusOf(response: unknown) {
    const status = response instanceof Response ? response.status : undefined
    const isUpgrade = this.#route?.method === 'WS' && (status ?? 200) === 200
    return isUpgrade ? 101 : status
  }
}
