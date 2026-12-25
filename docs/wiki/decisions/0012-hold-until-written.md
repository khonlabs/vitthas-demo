# 0012 Hold data until it is written

Status: accepted (2026-12-25)

## Context

After four failed writes to ClickHouse we used to drop the batch, and while waiting we kept accepting more without a limit. When PostgreSQL was down the receiver answered 500, which SDKs treat as not worth sending again, so they dropped the data at once.

## Decision

- Every byte that is received but not written yet counts toward one ceiling (`INGEST_MEMORY_MB`). It is measured by the real size of spans and not their number, because one span can be a thousand times larger than another.
- At the ceiling, answer 503 with `retry-after`, so the SDK holds the data itself, as OTLP specifies.
- `TraceBuffer` can use half of the ceiling. Beyond that it passes on the oldest traces early.
- When a write fails, try the same batch again without limit. Every batch has a token that ClickHouse remembers, so a batch that was written while its answer got lost isn't counted twice, not even in the statistics per minute.
- When an SDK sends a batch again because it got no answer, we recognize it by the hash of the whole batch. We remember the latest 10,000.
- When PostgreSQL is down, keep using the last result for each API key. Keys we have never seen get a 503.

## Consequences

- A database can restart or update without losing or doubling data. How long it can be down depends on the load and `INGEST_MEMORY_MB`.
- If `ingest` is stopped while ClickHouse is down, the held data is lost, and the log says how much.
- An API key revoked while PostgreSQL is down keeps working until it is back.

## Alternatives

- **A queue on disk or a message broker** lasts longer and survives a sudden stop, but gives users one more thing to look after. For a small team, memory is enough to cover a database restart.
