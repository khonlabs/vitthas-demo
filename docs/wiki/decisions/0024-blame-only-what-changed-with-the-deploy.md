# 0024 Blame a deploy only for what changed at that moment

Status: accepted (2026-12-26), extends [ADR 0013](0013-compare-deploys-with-confidence.md)

## Context

[ADR 0013](0013-compare-deploys-with-confidence.md) compares two hours before a deploy with two hours after it, and accepts that a problem with another cause can be blamed on the deploy. The [evaluation](../evaluation.md) on real apps showed how often that happens: in all three rounds, a payment provider that broke five minutes after a harmless deploy was blamed on that deploy. Small teams deploy many times a day, so there is nearly always a deploy close to an outage. A wrong name is worse than none, because people roll back a good version while the outage goes on.

## Decision

- Look for the moments when a route suddenly changed, and compare only the stretch right before the deploy with the stretch right after it. Other moments end a stretch, as a neighboring deploy already did.
- Find those moments with the split that explains the most of the spread between requests. It counts when it is 99.9% certain and larger than what we report for a deploy. When a straight line explains the spread certainly better, the route changed little by little and there is no moment.
- A problem that starts later is still reported, without a deploy, unless another issue already says it.
- For errors, repeated queries and slow external services, clear the suspected deploy once the first requests on the new version were certainly better than the ones since the problem began.
- Within the first 2 minutes the deploy keeps the blame. So little time after a deploy, it is by far the likelier cause.

## Alternatives

| Alternative | Why not |
| --- | --- |
| Compare only the first requests after the deploy | Needs a fixed number of requests. A small one misses real regressions, a large one still reaches into the outage |
| Never blame a deploy when the time went to an external service | A deploy that starts calling an external service on every request is a real cause, and is one of the incidents we test |
| Require the first half of the time after the deploy to be worse too | Simple, but takes twice as long to find every real regression, and fails again once the outage lasts longer than the quiet time before it |
| A library for change points, such as PELT | The usual ones are in Python and find many changes in long series. We need the one split next to a deploy, which is about 60 lines |

## Consequences

- One more query for each side of a deploy, only for routes that got worse.
- A deploy whose problem starts suddenly after many good requests, such as a connection pool that runs out, is no longer named. The issue is still there.
- An issue about an error can name a deploy in its first minute and clear it afterwards. An AI explanation from that minute is marked as outdated, because its evidence changed.
