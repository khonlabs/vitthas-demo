import {
  type Attributes,
  type Context,
  context,
  ROOT_CONTEXT,
  type Span,
  SpanKind,
  trace,
} from '@opentelemetry/api'
import { FW, type Layer, SDK_VERSION } from '@vitthas/semantics'
import { now } from './clock'
import { recordFailure } from './failure'
import { getRuntime, type Runtime } from './runtime'

export type StepOptions = {
  name: string
  layer: Layer
  /** ชื่อที่เฟรมเวิร์กใช้เรียกขั้นตอนนี้ */
  native: string
  attributes?: Attributes
  /** จบเร็วกว่านี้โดยไม่ล้มเหลวและไม่มี span อื่นอยู่ข้างใน ถือว่าไม่น่าสนใจและไม่ส่ง */
  notableMs?: number
}

export const SCOPE = '@vitthas/sdk'

const KINDS: Partial<Record<Layer, SpanKind>> = { job: SpanKind.CONSUMER, db: SpanKind.CLIENT }

/** งานที่จบเร็วกว่านี้และไม่ได้เรียกอะไรต่อไม่ช่วยอธิบายว่าคำขอช้าเพราะอะไร */
export const NOTABLE_MS = 1

const STEP = Symbol.for('vitthas.step')

/** span ใหม่ที่ไม่ใช่ของ SDK เรียกตอนเริ่ม ขั้นตอนที่ครอบอยู่จึงต้องถูกส่งด้วย */
export const keepEnclosing = (parent: Context) => (parent.getValue(STEP) as Step | undefined)?.keep()

/** หนึ่งขั้นตอนของเฟรมเวิร์กที่คำขอเดินผ่าน */
export class Step {
  readonly #startedAt = now()
  readonly #parent: Context
  readonly #context: Context
  readonly #span: Span
  /** 0 คือส่งแน่นอนแล้ว */
  #notableMs: number
  #endedAt: number | undefined

  constructor(options: StepOptions, parent: Context, runtime: Runtime) {
    const { name, layer, native, attributes, notableMs = 0 } = options
    // span ลูกจาก instrumentation อื่นบอกเราได้เฉพาะเมื่อ SDK เป็นผู้ตั้ง OpenTelemetry
    this.#notableMs = runtime.ownsProvider ? notableMs : 0
    this.#parent = parent
    this.#span = trace.getTracer(SCOPE, SDK_VERSION).startSpan(
      name,
      {
        startTime: this.#startedAt,
        kind: KINDS[layer] ?? SpanKind.INTERNAL,
        attributes: { ...attributes, [FW.name]: runtime.framework, [FW.layer]: layer, [FW.native]: native },
      },
      parent,
    )
    if (!this.#notableMs) keepEnclosing(parent)
    this.#context = trace.setSpan(parent, this.#span).setValue(STEP, this)
  }

  get context() {
    return this.#context
  }

  /** span ที่เกิดใน `fn` รวมถึงงาน async ที่ตามมา อยู่ใต้ขั้นตอนนี้ */
  run<T>(fn: () => T): T {
    return context.with(this.#context, fn)
  }

  /** ออกจากขั้นตอนนี้ก่อนเรียก `fn` ขั้นตอนถัดไปจึงเป็นพี่น้อง ไม่ใช่ลูก */
  exit<T>(fn: () => T): T {
    return context.with(this.#parent, fn)
  }

  end(error?: unknown) {
    if (this.#endedAt !== undefined) return
    if (error !== undefined) recordFailure(this.#span, error)
    this.#endedAt = now()
    if (!this.#notableMs) this.#span.end(this.#endedAt)
    else if (error !== undefined || this.#endedAt - this.#startedAt >= this.#notableMs) this.keep()
  }

  /** ขั้นตอนอาจจบไปแล้วตอนที่งานซึ่งมันสั่งทิ้งไว้เพิ่งเริ่ม จึงปิดด้วยเวลาที่จบจริง */
  keep() {
    if (!this.#notableMs) return
    this.#notableMs = 0
    keepEnclosing(this.#parent)
    if (this.#endedAt !== undefined) this.#span.end(this.#endedAt)
  }
}

/** ไม่มี trace อยู่แปลว่าไม่ได้อยู่ในคำขอ ผู้เรียกทำงานต่อโดยไม่วัด */
export function startStep(options: StepOptions): Step | undefined {
  const runtime = getRuntime()
  const parent = context.active()
  if (!runtime || !trace.getSpan(parent)) return undefined
  return new Step(options, parent, runtime)
}

/** งานเบื้องหลังเริ่ม trace ของตัวเอง ถึงจะถูกสั่งจากในคำขอ */
export function startJob(options: Pick<StepOptions, 'name' | 'native'>): Step | undefined {
  const runtime = getRuntime()
  return runtime && new Step({ ...options, layer: 'job' }, ROOT_CONTEXT, runtime)
}

/**
 * Promise ธรรมดาส่งตัวที่ต่อแล้วกลับไป error ที่ไม่มีใครรับจึงยังเตือนเหมือนเดิม
 * ส่วน Promise ที่ library เพิ่มความสามารถไว้ต้องส่งตัวเดิมกลับ ไม่อย่างนั้น method เหล่านั้นหายไป
 */
const isPlainPromise = (value: Promise<unknown>) =>
  value.constructor === Promise && Object.keys(value).length === 0

/** จบขั้นตอนเมื่อ Promise เสร็จ ค่าชนิดอื่นแปลว่างานเสร็จแล้ว */
export function endWhenSettled<T>(step: Step, result: T): T {
  if (!(result instanceof Promise)) {
    step.end()
    return result
  }
  const settled = result.then(
    (value) => {
      step.end()
      return value
    },
    (error) => {
      step.end(error)
      throw error
    },
  )
  if (isPlainPromise(result)) return settled as T
  settled.catch(() => {})
  return result
}

/**
 * วัดการเรียกหนึ่งครั้ง ค่าที่คืนและ error ที่โยนเหมือนไม่ได้วัด
 * `finish` บอกว่างานเสร็จเมื่อไร สำหรับเฟรมเวิร์กที่คืนอย่างอื่นนอกจาก Promise
 */
export function traceCall<T>(step: Step | undefined, call: () => T, finish = endWhenSettled<T>): T {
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
