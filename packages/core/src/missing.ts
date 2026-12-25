import { isEntrySpan } from './assemble'
import type { Span } from './span'

/**
 * What this trace is probably still missing.
 *
 * - `parent` The step around it in the same service. The SDK sends spans when they end, so children always arrive before parents. The request is still running.
 * - `service` The other side of a call between services. Each service sends on its own schedule, or the other side may not be connected here at all.
 */
export type Missing = 'nothing' | 'service' | 'parent'

export function missingFrom(spans: Span[]): Missing {
  const received = new Set(spans.map((span) => span.spanId))
  const parents = new Set(spans.map((span) => span.parentSpanId))
  let missing: Missing = 'nothing'
  for (const span of spans) {
    const orphan = span.parentSpanId !== null && !received.has(span.parentSpanId)
    if (orphan && !isEntrySpan(span, null)) return 'parent'
    // Work in a queue can start at any time, so there is nothing to wait for
    const unanswered = span.layer === 'external' && span.kind !== 'producer' && !parents.has(span.spanId)
    if (orphan || unanswered) missing = 'service'
  }
  return missing
}
