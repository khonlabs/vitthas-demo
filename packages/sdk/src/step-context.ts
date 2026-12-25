import { type Context, trace } from '@opentelemetry/api'
import type { Step } from './step'

/** An app may load the SDK as both ESM and CommonJS, and a step of one copy can be inside a step of the other */
const STEP = Symbol.for('vitthas.step')

/** OpenTelemetry does not export the key of the current span, so ask which one it reads */
let SPAN: symbol | undefined
trace.getSpan({ getValue: (key: symbol) => void (SPAN = key) } as Context)

/** The step that work in this context belongs to */
export const enclosing = (context: Context) => context.getValue(STEP) as Step | undefined

const NOTHING = Symbol('nothing')

/**
 * The context as it is now. One that points at the open step of an Elysia request changes when that step ends,
 * but a step has to remember where it started. OpenTelemetry copies all values whenever one is set or deleted.
 */
export const settle = (context: Context) =>
  context instanceof StepContext ? context : context.deleteValue(NOTHING)

/**
 * The context inside a step. The usual way, `trace.setSpan`, needs a span for every step and copies all values each time.
 * This one makes the span when someone asks for it, because most steps are too short to be sent.
 */
export class StepContext implements Context {
  readonly #step: Step
  /** Everything but the span and the step, so the contexts of steps inside steps do not hold on to each other */
  readonly #rest: Context

  /** `parent` has to be one from `settle` */
  constructor(step: Step, parent: Context) {
    this.#step = step
    this.#rest = parent instanceof StepContext ? parent.#rest : parent
  }

  getValue(key: symbol) {
    if (key === STEP) return this.#step
    return key === SPAN ? this.#step.span : this.#rest.getValue(key)
  }

  setValue(key: symbol, value: unknown) {
    return this.#copy().setValue(key, value)
  }

  deleteValue(key: symbol) {
    return this.#copy().deleteValue(key)
  }

  #copy() {
    return trace.setSpan(this.#rest, this.#step.span).setValue(STEP, this.#step)
  }
}
