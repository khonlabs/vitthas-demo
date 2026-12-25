# 0004 Count every request, keep only selected spans

Status: accepted (2026-12-25)

## Context

If sampling dropped whole traces, request counts, p95 and failure rates would be off by whatever policy is set, and comparing before and after a deploy could not be trusted.

## Decision

Assemble the trace first, then split it in two.

- `requests` and `exceptions` get every row, whatever is decided.
- `spans` are only written for traces the policy keeps, with the reason in `sample_reason`.

## Consequences

- Every number on the pages comes from all requests. Nothing has to be scaled back up by the sampling rate.
- `spans` take up most of the space, so sampling still saves nearly all of it.
- A request that isn't kept only shows its summary and its time by layer. The page has to say why (`trace.sampled === false`).
- A changed policy can be tried on past data, because `requests` has everything needed to decide.
