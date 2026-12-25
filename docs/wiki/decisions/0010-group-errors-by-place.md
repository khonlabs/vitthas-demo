# 0010 Group errors by where they happen

Status: accepted (2026-12-25)

## Context

The first method used the type, the message and the top three app frames. Measured on real errors, it only grouped 66% of the pairs that belong together, because a function called from two routes became two issues. The group ID is tied to the status a team sets. Changing it later loses that status, so it had to be chosen well before there are users.

## Decision

- Use the type, the message with values of one occurrence replaced, and the single app function where it happened. All the rules are in [Error grouping](../error-grouping.md).
- These are rules that can be explained, not machine learning. The page can show why two errors are the same, and the result is always the same.
- Measure with `bun run eval:fingerprint` before changing the rules.
- The `error_groups` table in ClickHouse keeps the first and latest occurrence of each group through a materialized view. The status people set is in `issue` in PostgreSQL.

## Alternatives

| Alternative | Why not |
| --- | --- |
| Type and top frame, without the message | Higher recall, but it merges different problems in the same function more often. A hidden problem is worse than a duplicate one |
| Similarity of messages, or embeddings | Groups more flexibly, but groups change with incoming data, so a status doesn't stay put, and users can't check the reason |
| Computing groups in the worker from all of `exceptions` | It would read the whole table every time. With a materialized view the work depends on the number of groups, not errors |

## Consequences

- An error knows its group as soon as `ingest` has it, so each request can link to the group right away.
- `error_groups` lives as long as `METRIC_RETENTION_DAYS`, so the page can say when an error was first seen even after that occurrence has expired.
- Errors stored before a change of method stay in their old group until they expire.
