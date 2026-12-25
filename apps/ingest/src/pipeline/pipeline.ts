import { type ClickHouse, toRows } from '@vitthas/clickhouse'
import type { SamplingPolicy } from '@vitthas/contracts'
import { assembleTrace, decideSampling, type SamplingDecision, type Span } from '@vitthas/core'
import type { Logger } from '@vitthas/runtime'
import { RecentMap } from '../recent-map'
import { BatchWriter } from './batch-writer'
import { type CompleteTrace, TraceBuffer, type TraceBufferOptions } from './trace-buffer'

const TICK_MS = 500
/** Docker waits 30 seconds before killing the process */
const CLOSE_GRACE_MS = 20_000
/** Remembers decisions on past traces for parts that arrive late */
const SETTLED_TRACES = 50_000
/** Under heavy load it switches between full and free often, so an occasional warning is enough */
const FULL_WARNING_MS = 60_000

type PipelineOptions = {
  clickhouse: Pick<ClickHouse, 'insert'>
  log: Logger
  policyOf: (projectId: string) => SamplingPolicy
  waits: Omit<TraceBufferOptions, 'maxBytes'>
  /** All data that may be held, from receiving it until it is in the database */
  maxBytes: number
}

type Settled = { sampling: SamplingDecision; rootSeen: boolean }

/** Collects complete traces, assembles requests, decides sampling and writes in batches */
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
      // A job that a request put in a queue is a root too, but the request itself may still be on its way
      const rootSeen =
        earlier?.rootSeen ||
        trace.requests.some(
          ({ isRoot, entry }) => isRoot && (entry.kind !== 'consumer' || entry.parentSpanId === null),
        )
      settled.set(key, { sampling, rootSeen })
      writer.add(toRows(projectId, trace, sampling))
    } catch (error) {
      // One trace that cannot be processed must not take down a process holding traces of every project
      log.error('Could not assemble a trace, skipping it', { projectId, traceId, error })
    }
  }

  // The other half is left for data waiting to be written
  const buffer = new TraceBuffer({ ...waits, maxBytes: maxBytes / 2 }, settle)
  const timer = setInterval(() => {
    buffer.flush()
    void writer.flush()
  }, TICK_MS)

  let warnedAt = 0
  return {
    /** False when the backlog is full. Ask before decoding the data, to spend no CPU on what cannot be accepted. */
    accepting(now = Date.now()) {
      const heldBytes = buffer.bytes + writer.bytes
      if (heldBytes < maxBytes) return true
      if (now - warnedAt >= FULL_WARNING_MS) {
        warnedAt = now
        log.warn('The backlog is full, apps will be asked to send again later', { heldBytes })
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
