import { type ClickHouse, toRows } from '@vitthas/clickhouse'
import type { SamplingPolicy } from '@vitthas/contracts'
import { assembleTrace, type DecideSampling, type Span } from '@vitthas/core'
import type { Logger } from '@vitthas/runtime'
import { BatchWriter } from './batch-writer'
import { TraceBuffer, type TraceBufferOptions } from './trace-buffer'

const TICK_MS = 500

type PipelineOptions = {
  clickhouse: ClickHouse
  log: Logger
  buffer: TraceBufferOptions
  decide: DecideSampling
  policyOf: (projectId: string) => SamplingPolicy
}

/** รวม trace ให้ครบ ประกอบเป็นคำขอ ตัดสิน sampling แล้วเขียนเป็นชุด */
export function startPipeline({ clickhouse, log, buffer: options, decide, policyOf }: PipelineOptions) {
  const writer = new BatchWriter(clickhouse, log)
  const buffer = new TraceBuffer(options, ({ projectId, spans }) => {
    try {
      const trace = assembleTrace(spans)
      writer.add(toRows(projectId, trace, decide(trace, policyOf(projectId))))
    } catch (error) {
      // trace ที่ประมวลผลไม่ได้ตัวเดียวต้องไม่ล้ม process ที่ถือ trace ของทุกโปรเจกต์อยู่
      log.error('ประกอบ trace ไม่สำเร็จ ข้าม trace นี้', { projectId, traceId: spans[0].traceId, error })
    }
  })
  const timer = setInterval(() => {
    buffer.flushIdle()
    void writer.flush()
  }, TICK_MS)
  return {
    accept: (projectId: string, spans: Span[]) => buffer.add(projectId, spans),
    async stop() {
      clearInterval(timer)
      buffer.drain()
      await writer.flush()
    },
  }
}
export type Pipeline = ReturnType<typeof startPipeline>
