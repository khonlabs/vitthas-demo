# 0002 One image, three processes

Status: accepted (2026-12-25)

## Context

The teams we build for have no DevOps. Installing has to take one command and fit on a small machine, but receiving traces must not stop when the web app has a problem.

## Decision

Write a modular monolith, build it into one Docker image, and run it as `web`, `ingest` and `worker`. `migrate` runs once before all of them.

## Consequences

- Every process always has the same version, so internal APIs never disagree.
- `ingest` can crash or restart while the web app stays up, and the other way round.
- There can only be one `ingest`, because it assembles traces in memory. Scaling it would mean splitting by `trace_id`, which is outside the project's scope (no clustering).

## Alternatives

- **A single process** is slightly simpler, but heavy queries from the web app would slow down receiving.
- **Microservices in separate repositories** mean looking after contracts between services and several images, with no benefit at this size.
