# Evaluation

Answers objective 4: how much the SDK slows an app down, and whether users find a cause faster than with logs. It also measures how much one ingest can take and how well detection works on real apps. The full tables and the charts for chapter 4 are in the [report](../../evaluation/results/report.md), which is in Thai like the thesis and is built from the raw values next to it.

- **Overhead**: at most 1.7 ms more median response time, and 0.03 to 0.7 ms more CPU per request. That is less than standard OpenTelemetry in Elysia, and more in NestJS routes with queries
- **Capacity**: one ingest on one CPU takes 3,000 traces per second with the default settings
- **Detection**: all 36 planted reports came, in 0.2 to 4.3 minutes. Those that a code change caused name the right deploy, and those that an external service caused name none. There was no false alarm in 10.8 hours
- **Time to root cause**: not measured yet, because it needs participants

## SDK overhead

`bun run eval:overhead` measures the same app in four variants: no SDK, standard OpenTelemetry, Vitthas, and Vitthas while the collector never answers. It runs Elysia on Bun, NestJS on Bun and NestJS on Node.js.

- There are four kinds of work: an instant answer, 1 query, 4 queries, and a transaction that writes. The database is a real PostgreSQL.
- The app has one CPU to itself. The database, the load generator (k6) and the collector share the rest.
- Normal load is 400 requests per second and gives the response times. Full load hits one route at a time and gives the CPU per request.
- Every round measures every variant in random order and compares inside the round. The 95% confidence intervals come from the paired differences.
- Both SDKs send only traces, as compressed OTLP JSON, so the difference comes from how they collect.

The numbers are from SDK 0.3.0. Median response time at normal load, in milliseconds. The brackets hold the 95% confidence interval of the difference. No request failed in six rounds.

| App | Work | No SDK | OpenTelemetry adds | Vitthas adds |
| --- | --- | --- | --- | --- |
| Elysia on Bun | 1 query | 0.98 | 0.28 (-0.01 to 0.58) | 0.27 (0.09 to 0.45) |
| Elysia on Bun | 4 queries | 1.90 | 0.79 (0.21 to 1.37) | 0.80 (0.44 to 1.15) |
| NestJS on Bun | 1 query | 1.10 | 0.36 (0.11 to 0.60) | 0.51 (0.18 to 0.85) |
| NestJS on Bun | 4 queries | 2.13 | 0.86 (0.50 to 1.22) | 1.02 (0.37 to 1.66) |
| NestJS on Node.js | 1 query | 1.24 | 0.63 (0.08 to 1.18) | 0.90 (0.29 to 1.51) |
| NestJS on Node.js | 4 queries | 2.42 | 1.24 (0.56 to 1.92) | 1.52 (0.67 to 2.37) |

Requests per second when the app has one full CPU, and the share left compared with no SDK. It comes from the CPU per request, because on some routes the database is full first.

| App | Work | No SDK | OpenTelemetry | Vitthas |
| --- | --- | --- | --- | --- |
| Elysia on Bun | instant answer | 63,873 | 12,070 (19%) | 22,028 (34%) |
| Elysia on Bun | 4 queries | 5,236 | 1,723 (33%) | 1,704 (33%) |
| NestJS on Bun | instant answer | 28,728 | 6,177 (22%) | 8,448 (29%) |
| NestJS on Bun | 4 queries | 4,703 | 1,775 (38%) | 1,440 (31%) |
| NestJS on Node.js | instant answer | 24,577 | 5,688 (23%) | 6,296 (26%) |
| NestJS on Node.js | 4 queries | 3,466 | 1,325 (38%) | 1,028 (30%) |

- Users will not notice the added time. The median grows by at most 1.7 ms on every route, and the 95th percentile by 0.7 to 10 ms.
- The CPU cost is real. Each request takes 0.03 to 0.7 ms more CPU, so an app that already runs at full CPU needs more machines. At 400 requests per second the app goes from 14 to 22% of a CPU to 29 to 42%.
- Most of the cost is tracing itself. Standard OpenTelemetry costs nearly as much:
  - An Elysia request takes 45% less CPU with Vitthas than with OpenTelemetry when the answer is instant, and about the same when it has queries (8% less to 1% more).
  - A NestJS request takes 10 to 27% less when the answer is instant, and 14 to 29% more when it has queries.
- A collector that never answers does not slow the app down further. It costs 45 to 55 MB more memory, because the spans wait to be sent.
- Compare variants inside one run, not between runs. The machine is a virtual one in the cloud whose speed changes. The same app without an SDK was 10 to 47% slower in this run than in one four hours earlier.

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
| N+1 queries | slower, repeated query | 2.8, 0.8 min | 3.2, 1.1 min | 3.3, 2.2 min |
| Search without an index | slower | 2.9 min | 3.2 min | 3.3 min |
| Missing coupon not checked | failing more, error | 2.9, 0.2 min | 4.3, 0.2 min | 3.3, 0.3 min |
| Slow hash in the auth guard | slower, on 3 routes | 2.9 min | 3.2 min | 3.3 min |
| Slow query in the service behind | slower | 2.9 min | 3.2 min | 3.3 min |
| Calls the shipping provider on every request | slower | 3.9 min | 3.2 min | 3.3 min |
| Payment provider becomes slow | slow external service | 2.9 min | 3.2 min | 3.4 min |
| Payment provider fails now and then | error | 0.4 min | 0.3 min | 0.6 min |

- All 30 reports about the six code changes blame the right deploy. That includes the slow query, where the service that customers see is not the one that changed.
- All 6 reports about the payment provider blame no deploy, although a harmless one happened 5 minutes earlier.
- Slower routes take about 3 minutes, because the comparison skips the first 2 minutes after a deploy and runs once a minute.
- Keeping fewer normal traces changes nothing. The times differ between rounds because customers arrive at random.
- Nothing else was reported in 10.8 hours of use and 57 harmless deploys, except the requests that really fail while a service restarts for a deploy. That error was reported 7 times. It happens only a few times in a row, so 5 of the reports name the last deploy of the calling service instead of the one that restarted.

### Before and after ADR 0024

The first run of this experiment found that detection blamed harmless deploys for faults of the payment provider. [ADR 0024](decisions/0024-blame-only-what-changed-with-the-deploy.md) is the answer to that, and the table above was measured after it. The raw values of the first run stay in `evaluation/results/detection-before-0024.json`.

| | Before | After |
| --- | --- | --- |
| Problems found | 35 of 36 | 36 of 36 |
| Right deploy, or none when no deploy did it | 31 of 36 | 36 of 36 |
| Extra reports | 7 | 0 |
| Payment provider becomes slow | 4.9 min, not found, 12.2 min with the wrong blame | 2.9, 3.2, 3.4 min |
| Payment provider fails now and then | 0.6, 0.3, 0.2 min, all with the wrong blame | 0.4, 0.3, 0.6 min |

- Six of the extra reports said that the slow or failing route got worse because of the harmless deploy. The seventh was a false alarm: `GET /search` went from 22 to 32 ms just after a deploy. Nothing was changed for that one, so it can happen again.
- The SDK also changed between the two runs. To see the effect of detection alone, we recorded all nine shops again and played the same traces to the old and the new code. Only the two faults of the payment provider came out differently, at 100%, 25% and 5% kept.
- The change was written with these incidents in mind, so the second run shows that they are solved, not how often it is right about others. `bun run eval:regressions` checks it on other systems, with 70 of 70 problems found and no false alarm, as before.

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
