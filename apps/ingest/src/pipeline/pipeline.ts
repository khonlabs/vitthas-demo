import { type ClickHouse, toRows } from '@vitthas/clickhouse'
import type { SamplingPolicy } from '@vitthas/contracts'
import { assembleTrace, decideSampling, type SamplingDecision, type Span } from '@vitthas/core'
import type { Logger } from '@vitthas/runtime'
import { RecentMap } from '../recent-map'
import { BatchWriter } from './batch-writer'
import { type CompleteTrace, TraceBuffer, type TraceBufferOptions } from './trace-buffer'

const TICK_MS = 500
/** Docker รอ 30 วินาทีก่อนบังคับหยุด */
const CLOSE_GRACE_MS = 20_000
/** จำผลของ trace ที่ตัดสินไปแล้วไว้ใช้กับส่วนที่มาช้า */
const SETTLED_TRACES = 50_000
/** ตอนโหลดสูงจะเต็มและว่างสลับกันถี่ เตือนเป็นระยะก็พอ */
const FULL_WARNING_MS = 60_000

type PipelineOptions = {
  clickhouse: Pick<ClickHouse, 'insert'>
  log: Logger
  policyOf: (projectId: string) => SamplingPolicy
  waits: Omit<TraceBufferOptions, 'maxBytes'>
  /** ข้อมูลทั้งหมดที่ถือไว้ได้ ตั้งแต่รับเข้ามาจนเขียนลงฐานข้อมูลเสร็จ */
  maxBytes: number
}

type Settled = { sampling: SamplingDecision; rootSeen: boolean }

/** รวม trace ให้ครบ ประกอบเป็นคำขอ ตัดสิน sampling แล้วเขียนเป็นชุด */
export function startPipeline({ clickhouse, log, policyOf, waits, maxBytes }: PipelineOptions) {
  const writer = new BatchWriter(clickhouse, log)
  const settled = new RecentMap<Settled>(SETTLED_TRACES)

  function settle({ projectId, spans }: CompleteTrace) {
    const { traceId } = spans[0]
    try {
      const key = `${projectId}:${traceId}`
      const earlier = settled.get(key)
      const trace = assembleTrace(spans, { rootSeen: earlier?.rootSeen })
      const sampling = decideSampling(trace, policyOf(projectId), earlier?.sampling)
      const rootSeen = earlier?.rootSeen || trace.requests.some((request) => request.isRoot)
      settled.set(key, { sampling, rootSeen })
      writer.add(toRows(projectId, trace, sampling))
    } catch (error) {
      // trace ที่ประมวลผลไม่ได้ตัวเดียวต้องไม่ล้ม process ที่ถือ trace ของทุกโปรเจกต์อยู่
      log.error('ประกอบ trace ไม่สำเร็จ ข้าม trace นี้', { projectId, traceId, error })
    }
  }

  // อีกครึ่งหนึ่งเหลือไว้ให้ส่วนที่รอเขียน
  const buffer = new TraceBuffer({ ...waits, maxBytes: maxBytes / 2 }, settle)
  const timer = setInterval(() => {
    buffer.flush()
    void writer.flush()
  }, TICK_MS)

  let warnedAt = 0
  return {
    /** false เมื่อค้างเต็มแล้ว ถามก่อนแปลงข้อมูลที่ส่งมา จะได้ไม่เสีย CPU กับสิ่งที่รับไม่ไหว */
    accepting(now = Date.now()) {
      const heldBytes = buffer.bytes + writer.bytes
      if (heldBytes < maxBytes) return true
      if (now - warnedAt >= FULL_WARNING_MS) {
        warnedAt = now
        log.warn('ข้อมูลค้างเต็มแล้ว แอปจะถูกขอให้ส่งใหม่ภายหลัง', { heldBytes })
      }
      return false
    },
    accept: (projectId: string, spans: Span[]) => buffer.add(projectId, spans),
    async stop() {
      clearInterval(timer)
      buffer.drain()
      await writer.close(CLOSE_GRACE_MS)
    },
  }
}
export type Pipeline = ReturnType<typeof startPipeline>
