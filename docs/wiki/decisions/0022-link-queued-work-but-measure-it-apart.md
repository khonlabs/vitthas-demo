# 0022 Queued work continues the trace, but is measured apart

Status: accepted (2026-12-26)

## Context

A request that adds a job to a queue answers before the job starts. When the job fails, people want to know which request asked for it, so both belong in one trace. But a trace also decides how long a request took and whether it failed, and nobody waited for the job. Counting it would turn a request of 20 ms into one of 5 seconds, and mark a request as failed that the user saw succeed.

OpenTelemetry offers a link between two traces for this. Our pages, sampling and error grouping all work on one trace, so a link would hide the job from the request that caused it.

## Decision

- The SDK sends the trace along with a message, in the way each library has for it. `packages/sdk-nestjs` does so for BullMQ and for the clients of `@nestjs/microservices`. The job continues that trace.
- The kind of the span says who waited. `SERVER` is work that someone waits for, such as `@MessagePattern`. `CONSUMER` is work from a queue or an event.
- `packages/core` treats a `CONSUMER` that starts a service's work as a request of its own. It is a root, with its own time and its own failure, and is left out of the time, layers and failure of the request that queued it.
- The receiver waits for the request that queued a job, but never for a job after a `PRODUCER`. A queue can be hours behind.
- A job that waited longer than 60 seconds, or that repeats on a schedule, starts a trace of its own.

## Consequences

- The trace page shows the request and its jobs together, and the numbers of both stay right.
- A trace can have several roots. Code that looks for the start of a trace has to ask for the first one, not for the only one.
- Sampling can drop a request and still keep its job, when the job failed or was slow. The trace page is then about the job.
- An app with standard OpenTelemetry gets the same, because the kinds are part of its conventions.

## Alternatives not chosen

- **Always a trace of its own** is what 0.2.0 of the SDK did. The numbers were right, but nothing told which request a failed job came from.
- **Links between traces** need a second lookup on every page, and sampling could keep one side and drop the other.
