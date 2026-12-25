# Evaluation

Answers objective 4: how much the SDK slows an app down, and whether users find a cause faster than with logs. It also measures how much one ingest can take and how well detection works on real apps. The full tables and the charts for chapter 4 are in the [report](../../evaluation/results/report.md), which is in Thai like the thesis and is built from the raw values next to it.

TODO_SUMMARY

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

TODO_DETECTION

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
