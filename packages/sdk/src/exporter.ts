import { type ExportResult, ExportResultCode } from '@opentelemetry/core'
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace'
import { warn } from './log'

const REJECTED_KEY = [401, 403]

function explain(error: Error | undefined, target: string) {
  const { code } = (error ?? {}) as { code?: unknown }
  if (typeof code !== 'number') {
    return `ส่ง trace ไปที่ ${target} ไม่ได้ ตรวจว่า Vitthas เปิดอยู่และที่อยู่ถูกต้อง แอปทำงานต่อได้ตามปกติ`
  }
  if (REJECTED_KEY.includes(code)) return 'API key ไม่ถูกต้องหรือถูกยกเลิกแล้ว ดู key ได้ที่หน้าเชื่อมต่อของโปรเจกต์'
  return `${target} ตอบ HTTP ${code} แทนที่จะรับ trace`
}

/** บอกเมื่อเริ่มส่งไม่ได้และเมื่อกลับมาส่งได้ ไม่พิมพ์ซ้ำทุกชุด เพราะจะกลบ log ของแอป */
export class ReportingExporter implements SpanExporter {
  readonly #inner: SpanExporter
  readonly #target: string
  #failing = false

  constructor(inner: SpanExporter, target: string) {
    this.#inner = inner
    this.#target = target
  }

  get failing() {
    return this.#failing
  }

  export(spans: ReadableSpan[], done: (result: ExportResult) => void) {
    this.#inner.export(spans, (result) => {
      const failed = result.code === ExportResultCode.FAILED
      if (failed && !this.#failing) warn(explain(result.error, this.#target))
      if (!failed && this.#failing) warn('กลับมาส่ง trace ได้แล้ว')
      this.#failing = failed
      done(result)
    })
  }

  async forceFlush() {
    await this.#inner.forceFlush?.()
  }

  shutdown() {
    return this.#inner.shutdown()
  }
}
