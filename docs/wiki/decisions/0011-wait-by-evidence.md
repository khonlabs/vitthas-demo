# 0011 Wait for a trace by evidence of what is missing

Status: accepted (2026-12-25)

## Context

Tail-based sampling has to know the outcome of the whole trace before it decides, but OpenTelemetry has no signal that a trace has ended. We used to call it ended after 3 seconds without a new span, which is wrong in two common cases.

- An SDK sends a span when the span ends. A request that takes 10 seconds sends its guard first, then goes quiet until it ends. The slow traces we want to keep most were decided before we knew they were slow.
- Each service sends every 5 seconds, but not at the same moment. A downstream service that arrived first was counted as a new request, so there seemed to be more requests than there were.

## Decision

Look at the spans we have to see what is missing, and wait only as long as needed (`missingFrom` in `packages/core`).

| Evidence | Wait |
| --- | --- |
| Complete: every span has its parent and every outgoing call has an answer | 3 seconds after the last span |
| The other side of a call between services is missing | 8 seconds after the last span, longer than the SDK's sending interval |
| A parent in the same service is missing, so the request is still running | Up to 60 seconds after the first span |

- If the parent still hasn't come after 60 seconds, the trace counts as slow and is kept, because it is slower than any limit that can be set, or the app stopped halfway.
- We remember the outcome of the latest 50,000 traces. Parts that arrive later are kept or not like the first part, and don't count as a new start. If a late part failed or was slow but the first part wasn't kept, we still keep what is left.
- Random sampling uses the xxHash64 of the trace ID and not digits of the ID itself, because SDKs in some languages have already sampled by those digits, which would skew the result. ClickHouse can compute the same hash, so the preview matches the real decision for every trace.

## Consequences

- Complete traces show up as fast as before. Traces that call an external service show up about 5 seconds later.
- An app behind another system that sends `traceparent` but no traces to us always waits 8 seconds.
- One case is still counted twice: if a caller keeps working for more than 8 seconds after the service it called has answered, that service is counted as a start too.

## Alternatives

- **Waiting equally long for every trace**, like `decision_wait` in the OpenTelemetry Collector, is simpler. But then either every trace shows up late, or slow traces are incomplete.
- **Letting the SDK say that a trace has ended** only works for apps with our adapter.
