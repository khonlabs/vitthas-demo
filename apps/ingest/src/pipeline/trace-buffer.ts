import type { Span } from '@vitthas/core'

type Pending = { projectId: string; spans: Span[]; openedAt: number; touchedAt: number }

export type TraceBufferOptions = {
  /** ไม่มี span ใหม่มานานเท่านี้ถือว่า trace จบแล้ว */
  idleMs: number
  /** trace ที่ยาวไม่จบถูกส่งต่อเป็นช่วง ๆ เพื่อไม่ให้ค้างในหน่วยความจำ */
  maxAgeMs: number
  /** เกินนี้หยุดรับเพิ่ม แล้วให้ SDK ลองส่งใหม่ */
  maxSpans: number
}

export type CompleteTrace = { projectId: string; spans: [Span, ...Span[]] }

/** รวม span ที่ทยอยมาจากหลายบริการให้ครบทั้ง trace ก่อนประมวลผล เป็นหัวใจของ tail-based sampling */
export class TraceBuffer {
  readonly #traces = new Map<string, Pending>()
  #size = 0

  constructor(
    private readonly options: TraceBufferOptions,
    private readonly onComplete: (trace: CompleteTrace) => void,
  ) {}

  get size() {
    return this.#size
  }

  /** false เมื่อเต็ม ไม่รับบางส่วน ผู้ส่งจึงส่งชุดเดิมซ้ำได้โดยข้อมูลไม่ขาด */
  add(projectId: string, spans: Span[], now = Date.now()) {
    if (this.#size + spans.length > this.options.maxSpans) return false
    for (const span of spans) {
      const key = `${projectId}:${span.traceId}`
      const pending = this.#traces.get(key) ?? { projectId, spans: [], openedAt: now, touchedAt: now }
      pending.spans.push(span)
      pending.touchedAt = now
      this.#traces.set(key, pending)
    }
    this.#size += spans.length
    return true
  }

  flushIdle(now = Date.now()) {
    const { idleMs, maxAgeMs } = this.options
    for (const [key, pending] of this.#traces)
      if (now - pending.touchedAt >= idleMs || now - pending.openedAt >= maxAgeMs)
        this.#complete(key, pending)
  }

  /** ส่งต่อทุก trace ที่ค้างอยู่ ใช้ตอนปิด process */
  drain() {
    for (const [key, pending] of this.#traces) this.#complete(key, pending)
  }

  #complete(key: string, { projectId, spans }: Pending) {
    this.#traces.delete(key)
    this.#size -= spans.length
    const [first, ...rest] = spans
    if (first) this.onComplete({ projectId, spans: [first, ...rest] })
  }
}
