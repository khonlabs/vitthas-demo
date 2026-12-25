import { type Context as TraceContext, context } from '@opentelemetry/api'
import {
  endWhenSettled,
  NOTABLE_MS,
  now,
  safely,
  startStep,
  type Step,
  type StepOptions,
  type Timed,
} from '@vitthas/sdk'
import type { Next } from './hono'

/** The code after `await next()` runs in the same context as the code before it, so the context itself has to move on to another step */
class MovingContext implements TraceContext {
  current: TraceContext

  constructor(current: TraceContext) {
    this.current = current
  }

  getValue(key: symbol) {
    return this.current.getValue(key)
  }

  setValue(key: symbol, value: unknown) {
    return this.current.setValue(key, value)
  }

  deleteValue(key: symbol) {
    return this.current.deleteValue(key)
  }
}

/** Ends a step that failed, once it is known what the caller got for it */
export type EndFailed = (answeredWith?: number) => void

type Watch = {
  onFail: (end: EndFailed) => void
  /** The last error that the function answered itself and so did not throw */
  answeredError: () => unknown
}

/**
 * One function that a request passes. Middleware works twice, before `next()` and after it, and the functions behind it run in between.
 * Those are two steps, so neither of them counts the time of the others. The second one is only sent when it did something.
 */
export class HandlerStep implements Timed {
  readonly #options: StepOptions
  readonly #watch: Watch
  readonly #context: MovingContext
  /** An error that was there before belongs to another function */
  #oldError: unknown
  #step: Step
  #state: 'before next' | 'waiting' | 'after next' | 'done' = 'before next'

  constructor(options: StepOptions, step: Step, watch: Watch) {
    this.#options = options
    this.#watch = watch
    this.#oldError = watch.answeredError()
    this.#step = step
    this.#context = new MovingContext(step.context)
  }

  run<T>(fn: () => T): T {
    return context.with(this.#context, fn)
  }

  rename(name: string) {
    this.#step.describe({ name })
  }

  /** The functions behind this one become its siblings, not its children */
  next(next: Next) {
    this.#step.end()
    this.#state = 'waiting'
    return endWhenSettled(this.#step, this.#step.exit(next), () => safely(() => this.#resume()))
  }

  #resume() {
    if (this.#state !== 'waiting') return
    this.#state = 'after next'
    this.#oldError = this.#watch.answeredError()
    const { name, ...options } = this.#options
    const step = this.#step.exit(() =>
      startStep({ ...options, name: `${name} after next()`, notableMs: NOTABLE_MS }),
    )
    if (!step) return
    this.#step = step
    this.#context.current = step.context
  }

  end(thrown?: unknown) {
    safely(() => {
      const answered = this.#watch.answeredError()
      const error = thrown ?? (answered === this.#oldError ? undefined : answered)
      // Who answered the request is worth knowing, however fast it was
      if (this.#state === 'before next') this.#step.keep()
      // It failed without waiting for the functions behind it, as `timeout()` does
      if (error !== undefined) this.#resume()
      this.#state = 'done'
      const step = this.#step
      const endedAt = now()
      if (error === undefined) step.end()
      else this.#watch.onFail((answeredWith) => step.end(error, endedAt, answeredWith))
    })
  }
}
