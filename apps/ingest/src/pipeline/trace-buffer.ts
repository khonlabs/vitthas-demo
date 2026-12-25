import { type Missing, missingFrom, type Span } from '@vitthas/core'
import { approximateBytes } from './byte-size'

type Pending = {
  projectId: string
  spans: Span[]
  bytes: number
  openedAt: number
  touchedAt: number
  /** Calculated when the trace goes quiet, cleared when a new span arrives */
  missing: Missing | null
}

export type TraceBufferOptions = {
  /** How much longer a complete trace waits after its last span */
  idleMs: number
  /** The other side of a call between services is missing. Longer than an SDK's export interval, usually 5 seconds. */
  serviceWaitMs: number
  /** The longest one trace is held. Requests that run longer are passed on in parts. */
  maxAgeMs: number
  /** Above this, the oldest traces are passed on early */
  maxBytes: number
}

export type CompleteTrace = { projectId: string; spans: [Span, ...Span[]] }

/** Collects spans arriving from several services into whole traces before processing. This is the heart of tail-based sampling. */
export class TraceBuffer {
  /** In the order the traces arrived */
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

  /** Passes on traces that have waited enough, and the oldest ones when it uses more than its share of memory */
  flush(now = Date.now()) {
    for (const [key, pending] of this.#traces)
      if (this.#bytes > this.options.maxBytes || this.#isDue(pending, now)) this.#complete(key, pending)
  }

  /** Passes on every waiting trace, used when the process stops */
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
