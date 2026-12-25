import {
  type Attributes,
  type Context,
  context,
  ROOT_CONTEXT,
  type Span,
  SpanKind,
  trace,
} from '@opentelemetry/api'
import { getRPCMetadata } from '@opentelemetry/core'
import { FW, type Layer, SDK_VERSION } from '@vitthas/semantics'
import { now } from './clock'
import { recordFailure } from './failure'
import { getRuntime, type Runtime } from './runtime'
import { safely } from './safely'
import { enclosing, settle, StepContext } from './step-context'

export type StepOptions = {
  name: string
  layer: Layer
  /** What the framework calls this step */
  native: string
  attributes?: Attributes
  /**
   * Only when the layer does not say it. A step that puts work in a queue is `PRODUCER`, because nobody waits for that work.
   * A job is `CONSUMER` unless the sender waits for its answer, which makes it `SERVER`.
   */
  kind?: SpanKind
  /** Ending faster than this, without failing and without other spans inside, is not interesting and is not sent */
  notableMs?: number
  /** For work that is known only after it was done */
  startedAt?: number
}

export const SCOPE = '@vitthas/sdk'

const KINDS: Partial<Record<Layer, SpanKind>> = { job: SpanKind.CONSUMER, db: SpanKind.CLIENT }

/** Work that ends faster than this and calls nothing else does not help explain a slow request */
export const NOTABLE_MS = 1

/**
 * A loop that calls itself, such as polling with `setTimeout`, puts every round inside the one before it.
 * Without an end, the first request that started it would keep every round in memory for as long as the app runs.
 */
const MAX_DEPTH = 100

/** A new span from outside the SDK calls this when it starts, so the step around it has to be sent too */
export const keepEnclosing = (parent: Context) => enclosing(parent)?.keep()

/** One framework step that a request passes through */
export class Step {
  readonly depth: number
  /** The job that this step belongs to. A request is not a step, so it has none. */
  readonly job: Step | undefined
  readonly context: Context
  readonly #startedAt: number
  readonly #options: StepOptions
  readonly #parent: Context
  readonly #runtime: Runtime
  #span: Span | undefined
  /** 0 means it will certainly be sent */
  #notableMs: number
  #endedAt: number | undefined

  constructor(options: StepOptions, parent: Context, runtime: Runtime) {
    const around = enclosing(parent)
    this.#parent = settle(parent)
    this.depth = (around?.depth ?? 0) + 1
    this.job = options.layer === 'job' ? this : around?.job
    this.context = new StepContext(this, this.#parent)
    this.#options = options
    this.#startedAt = options.startedAt ?? now()
    this.#runtime = runtime
    // Child spans of other instrumentation can reach us only when the SDK set up OpenTelemetry itself
    this.#notableMs = runtime.ownsProvider ? (options.notableMs ?? 0) : 0
    if (this.#notableMs) return
    around?.keep()
    this.#span = this.#startSpan()
  }

  /** Most steps with `notableMs` are never sent, so the span is made when something first needs it */
  get span() {
    return (this.#span ??= this.#startSpan())
  }

  #startSpan() {
    const { name, layer, native, attributes, kind = KINDS[layer] ?? SpanKind.INTERNAL } = this.#options
    return trace.getTracer(SCOPE, SDK_VERSION).startSpan(
      name,
      {
        startTime: this.#startedAt,
        kind,
        attributes: {
          ...attributes,
          [FW.name]: this.#runtime.framework,
          [FW.layer]: layer,
          [FW.native]: native,
        },
      },
      this.#parent,
    )
  }

  /** Spans created in `fn`, including async work that follows, go under this step */
  run<T>(fn: () => T): T {
    return context.with(this.context, fn)
  }

  /** Leaves this step before calling `fn`, so the next step is a sibling and not a child */
  exit<T>(fn: () => T): T {
    return context.with(this.#parent, fn)
  }

  /** Adds what the framework tells only after the step has started */
  describe({ name, attributes }: Partial<Pick<StepOptions, 'name' | 'attributes'>>) {
    if (name) this.span.updateName(name)
    if (attributes) this.span.setAttributes(attributes)
  }

  /** An answer often comes after the step that failed, so `answeredWith` may only be known once `endedAt` has passed */
  end(error?: unknown, endedAt = now(), answeredWith?: number) {
    if (this.#endedAt !== undefined) return
    if (error !== undefined) safely(() => recordFailure(this.span, error, answeredWith))
    this.#endedAt = endedAt
    if (!this.#notableMs) this.span.end(this.#endedAt)
    else if (error !== undefined || this.#endedAt - this.#startedAt >= this.#notableMs) this.keep()
  }

  /** The step may already have ended when work it left behind starts, so close it with the real end time */
  keep() {
    if (!this.#notableMs) return
    this.#notableMs = 0
    keepEnclosing(this.#parent)
    if (this.#endedAt !== undefined) this.span.end(this.#endedAt)
  }
}

/** Without a trace this is not inside a request, so the caller runs unmeasured */
export function startStep(options: StepOptions): Step | undefined {
  const runtime = getRuntime()
  if (!runtime) return undefined
  const parent = context.active()
  const around = enclosing(parent)
  if (around ? around.depth === MAX_DEPTH : !trace.getSpan(parent)) return undefined
  return safely(() => new Step(options, parent, runtime))
}

export type JobOptions = Omit<StepOptions, 'layer'> & {
  /** The work that asked for this job, read from the message with `receiveContext` */
  parent?: Context
}

/** A background job starts its own trace, even when it is started from a request, unless it says who asked for it */
export function startJob({ parent = ROOT_CONTEXT, ...options }: JobOptions): Step | undefined {
  const runtime = getRuntime()
  return runtime && safely(() => new Step({ ...options, layer: 'job' }, parent, runtime))
}

/** The request or job that the current step belongs to */
function entrySpan() {
  const active = context.active()
  return enclosing(active)?.job?.span ?? getRPCMetadata(active)?.span
}

/** For a request that only a later step can name, such as a GraphQL query. A request with a route keeps the name of its route. */
export const describeEntry = (name: string, attributes: Attributes) =>
  safely(() => entrySpan()?.updateName(name).setAttributes(attributes))

/**
 * For a request that fails without an HTTP status that says so, such as a GraphQL query, which always answers 200.
 * The current step comes first, because it is closer to where the error happened.
 */
export const failEntry = (error: unknown) =>
  safely(() => {
    for (const span of [trace.getActiveSpan(), entrySpan()]) if (span) recordFailure(span, error)
  })

/** What a call can be timed with. Besides a step, a framework may have one function that is made of several steps. */
export type Timed = { run<T>(fn: () => T): T; end(error?: unknown): void }

/**
 * A plain Promise returns the chained one, so an unhandled error still warns as before.
 * A Promise that a library has extended has to be returned as is, or its extra methods disappear.
 */
const isPlainPromise = (value: Promise<unknown>) =>
  value.constructor === Promise && Object.keys(value).length === 0

type Then = (
  onValue?: ((value: unknown) => unknown) | null,
  onError?: ((error: unknown) => unknown) | null,
) => unknown

/** Called once with what the work failed with, or with what it returned */
export type EndStep = (error: unknown, value?: unknown) => void

/**
 * A query of postgres.js or `Bun.sql` starts only when someone waits for it, and a part of a larger query never should.
 * Waiting for it here would run it, so the step waits until the app does.
 */
function endWhenAwaited(step: Timed, query: { then: Then }, end: EndStep) {
  const { then } = query
  const wait: Then = (onValue, onError) =>
    step.run(() =>
      then.call(
        query,
        (value) => {
          end(undefined, value)
          return onValue ? onValue(value) : value
        },
        (error) => {
          end(error)
          if (onError) return onError(error)
          throw error
        },
      ),
    )
  // eslint-disable-next-line unicorn/no-thenable -- it is one already, and only this copy of its method is replaced
  if (!Reflect.defineProperty(query, 'then', { value: wait, configurable: true, writable: true }))
    end(undefined)
}

type Chain = <T, R>(
  result: Promise<T>,
  onValue: (value: T) => R | Promise<R>,
  onError: (error: unknown) => void,
) => Promise<R>

/**
 * Does something when a Promise settles. `onError` only looks at the error, which goes on to the caller.
 * An error lists the functions that waited for it, and people read that in the log of their app.
 * On Bun the list stops at the first `.then`, and on Node.js every `await` of ours would add a line to it.
 */
export const chain: Chain = process.versions.bun
  ? async (result, onValue, onError) => {
      try {
        return onValue(await result)
      } catch (error) {
        onError(error)
        throw error
      }
    }
  : (result, onValue, onError) =>
      result.then(onValue, (error: unknown) => {
        onError(error)
        throw error
      })

/** Ends the step when the Promise settles. Any other value means the work is already done. */
export function endWhenSettled<T>(step: Timed, result: T, end: EndStep = (error) => step.end(error)): T {
  if (!(result instanceof Promise)) {
    end(undefined, result)
    return result
  }
  if (result.then !== Promise.prototype.then) {
    endWhenAwaited(step, result as { then: Then }, end)
    return result
  }
  const settled = chain(
    result,
    (value) => {
      end(undefined, value)
      return value
    },
    end,
  )
  if (isPlainPromise(result)) return settled as T
  settled.catch(() => {})
  return result
}

/**
 * Times one call. The return value and thrown errors are the same as without timing.
 * `finish` says when the work is done, for frameworks that return something other than a Promise.
 */
export function traceCall<T, S extends Timed = Timed>(
  step: S | undefined,
  call: () => T,
  finish: (step: S, result: T) => T = endWhenSettled,
): T {
  if (!step) return call()
  let result: T
  try {
    result = step.run(call)
  } catch (error) {
    step.end(error)
    throw error
  }
  return finish(step, result)
}
