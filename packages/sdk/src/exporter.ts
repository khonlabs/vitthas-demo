import { type ExportResult, ExportResultCode } from '@opentelemetry/core'
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace'
import { warn } from './log'

const REJECTED_KEY = [401, 403]

function explain(error: Error | undefined, target: string) {
  const { code } = (error ?? {}) as { code?: unknown }
  if (typeof code !== 'number') {
    return `Cannot send traces to ${target}. Check that Vitthas is running and the address is right. Your app keeps working as usual.`
  }
  if (REJECTED_KEY.includes(code))
    return "The API key is wrong or has been revoked. Find the key on your project's Connect page."
  return `${target} answered HTTP ${code} instead of accepting traces`
}

/** Reports when sending starts to fail and when it works again. Not on every batch, which would bury the app's own log. */
export class ReportingExporter implements SpanExporter {
  readonly #inner: SpanExporter
  readonly #target: string
  #failing = false
  #closing = false
  readonly #sending = new Set<Promise<void>>()

  constructor(inner: SpanExporter, target: string) {
    this.#inner = inner
    this.#target = target
  }

  get failing() {
    return this.#failing
  }

  /** The app is about to end. A receiver that does not answer must not keep it alive, one batch after the other. */
  close() {
    this.#closing = true
  }

  export(spans: ReadableSpan[], done: (result: ExportResult) => void) {
    if (this.#closing && this.#failing) return done({ code: ExportResultCode.FAILED })
    const { promise, resolve } = Promise.withResolvers<void>()
    this.#sending.add(promise)
    this.#inner.export(spans, (result) => {
      this.#sending.delete(promise)
      resolve()
      const failed = result.code === ExportResultCode.FAILED
      if (failed && !this.#failing) warn(explain(result.error, this.#target))
      if (!failed && this.#failing) warn('Sending traces works again')
      this.#failing = failed
      done(result)
    })
  }

  /** Also waits for batches that were already on their way */
  async forceFlush() {
    await Promise.all(this.#sending)
  }

  shutdown() {
    return this.#inner.shutdown()
  }
}
