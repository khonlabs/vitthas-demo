import { type Missing, missingFrom, type Span } from '@vitthas/core'
import { approximateBytes } from './byte-size'

type Pending = {
  projectId: string
  spans: Span[]
  bytes: number
  openedAt: number
  touchedAt: number
  /** คำนวณเมื่อ trace เริ่มเงียบ และล้างเมื่อมี span ใหม่ */
  missing: Missing | null
}

export type TraceBufferOptions = {
  /** trace ที่ครบแล้วรออีกเท่านี้หลัง span สุดท้าย */
  idleMs: number
  /** ขาดอีกฝั่งของการเรียกข้ามบริการ ต้องนานกว่ารอบส่งของ SDK ซึ่งปกติคือ 5 วินาที */
  serviceWaitMs: number
  /** นานที่สุดที่รอ trace หนึ่งตัว คำขอที่ทำงานนานกว่านี้ถูกส่งต่อเป็นช่วง ๆ */
  maxAgeMs: number
  /** เกินนี้ส่งต่อ trace ที่เก่าที่สุดก่อนเวลา */
  maxBytes: number
}

export type CompleteTrace = { projectId: string; spans: [Span, ...Span[]] }

/** รวม span ที่ทยอยมาจากหลายบริการให้ครบทั้ง trace ก่อนประมวลผล เป็นหัวใจของ tail-based sampling */
export class TraceBuffer {
  /** เรียงตามเวลาที่ trace เข้ามา */
  readonly #traces = new Map<string, Pending>()
  #bytes = 0

  constructor(
    private readonly options: TraceBufferOptions,
    private readonly onComplete: (trace: CompleteTrace) => void,
  ) {}

  get bytes() {
    return this.#bytes
  }

  add(projectId: string, spans: Span[], now = Date.now()) {
    for (const span of spans) {
      const key = `${projectId}:${span.traceId}`
      let pending = this.#traces.get(key)
      if (!pending) {
        pending = { projectId, spans: [], bytes: 0, openedAt: now, touchedAt: now, missing: null }
        this.#traces.set(key, pending)
      }
      const bytes = approximateBytes(span)
      pending.spans.push(span)
      pending.bytes += bytes
      pending.touchedAt = now
      pending.missing = null
      this.#bytes += bytes
    }
  }

  /** ส่งต่อ trace ที่รอพอแล้ว และตัวที่เก่าที่สุดเมื่อใช้หน่วยความจำเกินส่วนของตัวเอง */
  flush(now = Date.now()) {
    for (const [key, pending] of this.#traces)
      if (this.#bytes > this.options.maxBytes || this.#isDue(pending, now)) this.#complete(key, pending)
  }

  /** ส่งต่อทุก trace ที่ค้างอยู่ ใช้ตอนปิด process */
  drain() {
    for (const [key, pending] of this.#traces) this.#complete(key, pending)
  }

  #isDue(pending: Pending, now: number) {
    const { idleMs, serviceWaitMs, maxAgeMs } = this.options
    if (now - pending.openedAt >= maxAgeMs) return true
    const quietMs = now - pending.touchedAt
    if (quietMs < idleMs) return false
    pending.missing ??= missingFrom(pending.spans)
    if (pending.missing === 'parent') return false
    return pending.missing === 'nothing' || quietMs >= serviceWaitMs
  }

  #complete(key: string, { projectId, spans, bytes }: Pending) {
    this.#traces.delete(key)
    this.#bytes -= bytes
    const [first, ...rest] = spans
    if (first) this.onComplete({ projectId, spans: [first, ...rest] })
  }
}
