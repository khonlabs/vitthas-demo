# Evaluation

Answers objective 4: how much the SDK slows an app down, and whether users find a cause faster than with logs. It also measures how much one ingest can take and how well detection works on real apps. The full tables and the charts for chapter 4 are in the [report](../../evaluation/results/report.md), which is in Thai like the thesis and is built from the raw values next to it.

- **Overhead**: at most 1.2 ms more median response time, and 0.07 to 0.6 ms more CPU per request. Standard OpenTelemetry costs nearly as much
- **Capacity**: one ingest on one CPU takes 3,000 traces per second with the default settings
- **Detection**: every problem that a code change caused was found, with the right deploy, in 0.2 to 5.2 minutes. Faults of an external service were found too, but often blamed on the last deploy
- **Time to root cause**: not measured yet, because it needs participants

## SDK overhead

`bun run eval:overhead` measures the same app in four variants: no SDK, standard OpenTelemetry, Vitthas, and Vitthas while the collector never answers. It runs Elysia on Bun, NestJS on Bun and NestJS on Node.js.

- There are four kinds of work: an instant answer, 1 query, 4 queries, and a transaction that writes. The database is a real PostgreSQL.
- The app has one CPU to itself. The database, the load generator (k6) and the collector share the rest.
- Normal load is 400 requests per second and gives the response times. Full load hits one route at a time and gives the CPU per request.
- Every round measures every variant in random order and compares inside the round. The 95% confidence intervals come from the paired differences.
- Both SDKs send only traces, as compressed OTLP JSON, so the difference comes from how they collect.

Median response time at normal load, in milliseconds. The brackets hold the 95% confidence interval of the difference. No request failed in six rounds.

| App | Work | No SDK | OpenTelemetry adds | Vitthas adds |
| --- | --- | --- | --- | --- |
| Elysia on Bun | 1 query | 0.89 | 0.24 (0.04 to 0.44) | 0.43 (0.28 to 0.58) |
| Elysia on Bun | 4 queries | 1.64 | 0.52 (0.06 to 0.99) | 0.90 (0.51 to 1.29) |
| NestJS on Bun | 1 query | 0.91 | 0.37 (0.22 to 0.53) | 0.42 (0.24 to 0.60) |
| NestJS on Bun | 4 queries | 1.54 | 0.88 (0.54 to 1.22) | 1.09 (0.86 to 1.32) |
| NestJS on Node.js | 1 query | 1.12 | 0.29 (0.03 to 0.55) | 0.44 (0.11 to 0.77) |
| NestJS on Node.js | 4 queries | 1.96 | 0.90 (0.43 to 1.38) | 1.19 (0.55 to 1.83) |

Requests per second when the app has one full CPU, and the share left compared with no SDK. It comes from the CPU per request, because on some routes the database is full first.

| App | Work | No SDK | OpenTelemetry | Vitthas |
| --- | --- | --- | --- | --- |
| Elysia on Bun | instant answer | 72,162 | 12,921 (18%) | 11,699 (16%) |
| Elysia on Bun | 4 queries | 5,648 | 1,779 (31%) | 1,618 (29%) |
| NestJS on Bun | instant answer | 35,370 | 7,342 (21%) | 8,501 (24%) |
| NestJS on Bun | 4 queries | 5,133 | 1,915 (37%) | 1,583 (31%) |
| NestJS on Node.js | instant answer | 28,501 | 6,180 (22%) | 6,928 (24%) |
| NestJS on Node.js | 4 queries | 3,761 | 1,465 (39%) | 1,183 (31%) |

- Users will not notice the added time. The median grows by at most 1.2 ms on every route, and the 95th percentile by 1.5 to 7.5 ms.
- The CPU cost is real. Each request takes 0.07 to 0.6 ms more CPU, so an app that already runs at full CPU needs more machines. At 400 requests per second the app goes from 12 to 18% of a CPU to 28 to 37%.
- Most of the cost is tracing itself. Standard OpenTelemetry costs nearly as much. With Vitthas, a request to a route with queries takes 9 to 26% more CPU than with OpenTelemetry. An instant NestJS answer takes 10 to 14% less.
- These numbers are from SDK 0.2.0. In 0.3.0 the Elysia adapter works in another way ([ADR 0023](decisions/0023-wrap-elysia-instead-of-trace.md)) and most small steps no longer make a span. Without a network or a database around it, the CPU that the SDK adds to a request of an Elysia app went from 65 to 36 microseconds for an instant answer on Bun and from 142 to 45 on Node.js. With two hooks, a guard and a schema it went from 92 to 55 and from 212 to 73. Run `eval:overhead` again before chapter 4 is final
- A collector that never answers does not slow the app down further. It costs 50 to 66 MB more memory, because the spans wait to be sent.

## What one ingest can take

`bun run eval:capacity` runs the image users install, with one CPU for ingest and one for ClickHouse. It raises the load in steps of 20 seconds until ingest refuses data or falls more than 15 seconds behind, three times from an empty database. The data is generated and compressed beforehand, so the sender uses almost no CPU.

| Traces per second sent | Kept up | Spans per second | Receiver CPU | ClickHouse CPU | Receiver memory (MB) |
| --- | --- | --- | --- | --- | --- |
| 1,000 | 3 of 3 | 15,438 | 28% | 20% | 150 |
| 2,000 | 3 of 3 | 30,739 | 57% | 34% | 290 |
| 3,000 | 3 of 3 | 46,118 | 76% | 46% | 328 |
| 4,000 | 0 of 3 | 43,774 | 85% | 37% | 427 |

One receiver takes 3,000 traces per second, about 10.8 million per hour, with the default settings. At 4,000 it answers 503 to some batches because it reaches `INGEST_MEMORY_MB`, not because the CPU is full. A trace becomes readable about 8 seconds after the last batch at every load, which is how long the receiver waits for services that have not sent their part.

## Detection on real apps

The simulated systems in [detection](detection.md) have steadier traffic than reality. This experiment runs the online shop in `evaluation/shop`: a NestJS service that calls an Elysia service, with PostgreSQL and simulated external providers. The SDK comes from the files ingest serves, and traces go to the real ingest and worker.

- Each shop runs for 24 minutes at about 4 requests per second with Poisson arrivals. Harmless deploys happen before and after the incident. The later one follows after only 2 minutes, because that is when blame goes wrong most easily.
- `evaluation/incidents` has 8 incidents: six code changes that look reasonable, and two faults of the payment provider. A shop without an incident is the control.
- There are three rounds, keeping 100%, 25% and 5% of normal traces. A round opens nine shops at once, 27 in total. More shops at once would slow each other down in the database, and that would look like an incident.
- A finding is right when its kind, route, service and blamed deploy all match.

| Problem | Reported as | 100% kept | 25% kept | 5% kept |
| --- | --- | --- | --- | --- |
| N+1 queries | slower, repeated query | 2.8, 0.8 min | 3.1, 2.0 min | 3.2, 1.1 min |
| Search without an index | slower | 2.8 min | 3.1 min | 3.2 min |
| Missing coupon not checked | failing more, error | 3.9, 0.2 min | 5.2, 0.8 min | 3.2, 0.3 min |
| Slow hash in the auth guard | slower, on 3 routes | 2.8 min | 3.1 min | 3.3 min |
| Slow query in the service behind | slower | 2.8 min | 3.1 min | 3.3 min |
| Calls the shipping provider on every request | slower | 3.9 min | 3.1 min | 3.3 min |
| Payment provider becomes slow | slow external service | 4.9 min | not found | 12.2 min, wrong blame |
| Payment provider fails now and then | error | 0.6 min, wrong blame | 0.3 min, wrong blame | 0.2 min, wrong blame |

- All 30 reports about the six code changes blame the right deploy. That includes the slow query, where the service that customers see is not the one that changed.
- Slower routes take about 3 minutes, because the comparison skips the first 2 minutes after a deploy and runs once a minute.
- Keeping fewer normal traces changes nothing. The times differ between rounds because customers arrive at random.
- When the payment provider is at fault, the slower or failing route is always reported as well, and it blames the harmless deploy from 5 minutes earlier. The evidence still points at the payment provider. Nothing checks whether the first requests after the deploy were still fine.
- The slow provider is only recognized as a slow external service once half of the requests in the clock hour are slow. In the second round that had not happened when the shop closed, 12 minutes after the problem started.
- There was one false alarm in 10.8 hours of use and 57 harmless deploys: `GET /search` went from 22 to 32 ms just after a deploy. Each shop also reports the requests that really fail while a service restarts for a deploy.

## Time to root cause compared with logs

There is no result yet, because it needs real people. The study is ready to run: each participant finds the cause of four problems from the same shop, two with logs and two with Vitthas, in an order that covers every combination every 8 participants. The [study guide](../../evaluation/root-cause/README.md) covers how to run it, how many people it needs, how to grade, and the calculation that was fixed before collecting data.

## Limits

- Everything runs on one machine with separated CPUs, not on separate machines. The network is faster than in production, while caches and memory are still shared. Absolute values depend on the CPU, so use them to compare variants.
- The apps in the overhead test do less work than typical apps, so the relative slowdown of a real app is smaller than in the table. The added milliseconds stay about the same for the same number of steps.
- The project team wrote all eight incidents, and only one happens at a time. Real shops may have several at once.

## Running it again

Needs Docker, at least 4 CPUs and an idle machine. Run one command at a time.

| Command | Time | Run again after changing |
| --- | --- | --- |
| `bun run eval:overhead` | 45 minutes | `packages/sdk*` |
| `bun run eval:capacity` | 16 minutes | `apps/ingest` or `packages/clickhouse` |
| `bun run infra`, then `bun run eval:detection` | 80 minutes | `apps/worker/src/detect` or the thresholds in `packages/core/src/compare.ts` |
| `bun run eval:report` | a few seconds | any result |
