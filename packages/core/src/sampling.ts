import type { SampleReason, SamplingPolicy } from '@vitthas/contracts'
import type { AssembledTrace } from './assemble'

/** `reason` says why it was kept. Null means only the request summary is kept. */
export type SamplingDecision = { keep: true; reason: SampleReason } | { keep: false; reason: null }

const keep = (reason: SampleReason): SamplingDecision => ({ keep: true, reason })

/**
 * The position of a trace between 0 and 100. The same trace always gets the same position, even when sent again or after a restart.
 *
 * Hashed instead of using the trace id digits directly, because SDKs of some languages already sampled by those digits.
 * The preview in ClickHouse calculates the same value with `xxHash64(trace_id) % 10000 / 100`.
 */
export const samplingPosition = (traceId: string) => Number(Bun.hash.xxHash64(traceId) % 10_000n) / 100

/** A trace without a request yet, for example because only part of it arrived, is judged by the spans it has */
const failedIn = ({ requests, spans }: AssembledTrace) =>
  requests.length > 0 ? requests.some((request) => request.failed) : spans.some((span) => span.failed)

/**
 * Decides from the outcome of the whole trace, following the project's policy.
 *
 * `earlier` is the result of the previous part when a trace arrives in pieces. Later parts are kept along with it,
 * and if the previous part was dropped but this one failed or is slow, what is left is still kept.
 */
export function decideSampling(
  trace: AssembledTrace,
  policy: SamplingPolicy,
  earlier?: SamplingDecision,
): SamplingDecision {
  if (policy.keepErrors && failedIn(trace)) return keep('error')
  // A hanging request has no known duration yet, only that it is longer than the receiver is willing to wait
  if (trace.unfinished || trace.requests.some((request) => request.entry.durationMs > policy.slowMs))
    return keep('slow')
  if (earlier?.keep) return earlier
  return samplingPosition(trace.traceId) < policy.baselinePercent
    ? keep('baseline')
    : { keep: false, reason: null }
}
