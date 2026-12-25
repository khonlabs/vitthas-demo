# 0005 ClickHouse table design

Status: accepted (2026-12-25)

## Context

The pages ask three kinds of questions: all requests in a time range, one trace, and statistics per route over a long range.

## Decision

- `requests`, `spans` and `exceptions` are separate, each sorted by the question asked of it most often. Every table starts with `project_id`.
- Times are in milliseconds from the database to the page. `duration_ms` is a `Float64`, so it can hold microseconds.
- Attributes are a `Map(LowCardinality(String), String)`. They are only read one trace at a time and never searched.
- Partitions are daily, and whole partitions are dropped when they expire (`ttl_only_drop_parts`). `RETENTION_DAYS` sets the age.
- `request_stats_1m` and `service_versions` are materialized views of `requests`, for long ranges, alert rules and detecting deploys.

## Consequences

- Ranges up to 24 hours read `requests` directly, so any filter and count is exact. Longer ranges should read `request_stats_1m`.
- If attributes ever have to be searched, add a column or index for the ones really searched, not for the whole map.
- Change tables only with a new migration file, then run `bun run ch:generate` for the new types.
