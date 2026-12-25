# Tail-based sampling and the receiver

Vitthas waits for a trace to finish, then decides whether to keep its steps. Request counts, latency and failure rates always count every request, whatever share of traces is kept.

## What is kept

Checked in order. The first match is saved as the reason in `sample_reason`.

| Order | Reason | Condition | Default |
| --- | --- | --- | --- |
| 1 | `error` | Any service in the trace failed | On |
| 2 | `slow` | Any request in the trace was slower than the limit, or hadn't finished when the receiver stopped waiting | 500 ms |
| 3 | `baseline` | Picked by a hash of the trace ID, so the same trace always gets the same answer | 100% |

- Set per project on the Connect page, and in effect within 30 seconds. The page shows what the values being tried would have done over the last 24 hours
- The logic is in `decideSampling`, while the 24 hour preview is computed in ClickHouse. A change in one needs the same change in the other. An integration test compares them for every trace
- Traces that aren't kept still have all their rows in `requests` and `exceptions`

## Resilience

| What happens | What the receiver does |
| --- | --- |
| Spans of one trace arrive at different times | Waits by evidence of what is missing. See [ADR 0011](decisions/0011-wait-by-evidence.md) |
| An SDK sends the same batch twice | Gives the same answer and doesn't count twice |
| ClickHouse is down | Holds the data and writes it when ClickHouse is back. Nothing is lost or doubled. See [ADR 0012](decisions/0012-hold-until-written.md) |
| PostgreSQL is down | Keys that were used before keep working |
| Too much load, or the database is down for long | Reaches its ceiling and answers 503, so the SDK sends again |

## Load test results

Run with `bun run load-test` on 2026-12-25, on a 4 CPU, 16 GB machine that ran the sender, the receiver and the databases together. A simulated trace has 15 spans on average.

**The numbers don't change with sampling.** Four projects got the same traces. Services sent up to 5 seconds apart and 5% was sent twice. Meanwhile PostgreSQL was down for 35 seconds and ClickHouse for 15.

| Random sample (%) | Traces | Requests | Failed | p50 (ms) | p95 (ms) | Spans kept |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 2,000 | 3,671 | 53 | 36.038 | 296.077 | 30,639 (100%) |
| 25 | 2,000 | 3,671 | 53 | 36.038 | 296.077 | 7,892 (26%) |
| 5 | 2,000 | 3,671 | 53 | 36.038 | 296.077 | 1,887 (6%) |
| 0 | 2,000 | 3,671 | 53 | 36.038 | 296.077 | 444 (1%) |

**Memory has a ceiling.** Held data was limited to 64 MB, and the load was raised past what the receiver could take. The memory figure is for the whole process.

| Sent (traces/s) | Really received (traces/s) | Batches asked to send again | Peak memory (MB) |
| --- | --- | --- | --- |
| 400 | 405 | 0 | 111 |
| 1,600 | 1,616 | 0 | 168 |
| 6,400 | 2,880 | 736 | 266 |
| 12,800 | 2,323 | 6,555 | 351 |

Without the ceiling (measured once), the same 12,800 traces per second used 1,045 MB within the test, and 9,297 traces per second were really received because nothing had to be sent again. The ceiling trades speed in short bursts for not falling over under long load.

- With too much load for three and a half minutes, peak memory stayed between 227 and 326 MB, without rising over time
- With the default of 256 MB and ClickHouse down for 20 seconds at 1,600 traces per second, it peaked at 418 MB and no data was lost
- The preview on the settings page takes 0.6 seconds with 5 million requests in 24 hours

The received rate includes waiting to send again, and the sender used the same CPUs, so this is not yet the receiver's top capacity. Part H will measure it on separate machines.

## Limits

- The preview looks at requests that are already saved, so it doesn't count traces kept because they hadn't finished when the receiver stopped waiting as "slow"
- If a caller keeps working for more than 8 seconds after the service it called has answered, that service is also counted as the start of a trace
- A request that runs for more than 60 seconds is cut into parts, so its time by layer misses the first part
- If `ingest` is stopped while ClickHouse is down, the data held in memory is lost
