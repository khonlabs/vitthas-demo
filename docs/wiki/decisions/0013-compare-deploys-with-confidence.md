# 0013 Compare before and after a deploy with confidence intervals

Status: accepted (2026-12-25)

## Context

The system has to say on its own which deploy made which route worse. A small team gets tens of requests per route per hour, and a p95 from that many swings by more than 20% on its own. Fixed thresholds would raise a false alarm after nearly every deploy, and people would stop trusting them. When several services deploy within minutes of each other, time alone can't tell which one is the cause.

## Decision

- Split before and after by the `service.version` a trace really ran on, not just by time, so two versions running side by side during a rolling deploy don't mix. Apps that send no version are split by time.
- Measure where the trace enters the system, because users feel the whole request, but only for traces that pass through the deployed service.
- Raise an issue when the lower end of the confidence interval is still worse than the threshold. An interval that is too wide gives "too few requests to compare", not "normal".
- The deploy page computes live with the worker's own code, so the two never disagree.
- Measure with `bun run eval:regressions` before changing a threshold.

All the rules and numbers are in [Issue detection](../detection.md).

## Alternatives

| Alternative | Why not |
| --- | --- |
| Fixed thresholds, such as p95 up by 20% | The simplest, but often wrong with few requests. See the comparison in [Issue detection](../detection.md#accuracy) |
| Mann-Whitney U, or a bootstrap of p95 | No assumption about the shape of latency, but every value has to leave the database. ClickHouse computes the mean and variance of ln(time) in one query |
| Learning what is normal from several days of history | Doesn't work on the first day after installing, and is hard to explain to users who want to check it |

## Consequences

- A route that got slightly slower, or has very few requests, isn't reported until there are enough requests.
- A problem that starts together with a deploy but has another cause, such as an outage at a destination, can still be blamed on the deploy. The pages therefore say "after the deploy" and not "because of the deploy".
- The verdict comes from all requests, but the step behind it comes from kept traces. If sampling kept none from that period, that piece of evidence is missing.
