# Plan

## Status

| Part | Status |
| --- | --- |
| Design documents, schemas, API contracts, CI, wiki | Done |
| One-command install, first account, projects, API keys, waiting for the first trace | Done |
| Install from one downloaded file, image for Intel and ARM, release workflow | Done, 0.1.0 is published. See the [README](../../README.md) and [Operate](operations.md) |
| Receive OTLP, assemble traces, self time, fingerprints, write to ClickHouse | Done |
| A. [Tail-based sampling and receiver resilience](sampling.md) | Done |
| Overview (request count, latency, errors), requests, trace waterfall | Done |
| Service map with a panel for each service, layout after Railway and Vercel | Done, see [Screens and writing](ui.md#layout) |
| [Health checks](decisions/0021-hide-health-checks-when-reading.md) left out of the numbers, with the paths in the project settings | Done |
| Detect deploys from versions in traces, and accept `POST /v1/deploys` | Done |
| B. SDK and adapters for Elysia v1 and NestJS, framework choice on the first-run page | Done, see [adapters](adapters.md) |
| Routes, errors and projects pages, error grouping with measured accuracy, reopening issues that happen again | Done, see [Error grouping](error-grouping.md) |
| Compare before and after a deploy, detectors for latency, error rate, repeated queries and slow external services, issues page | Done, see [Issue detection](detection.md) |
| E. AI explains issues and cites evidence, AI settings | Done, see [AI explanations](explanations.md) |
| F. Alert rules with a preview on past data, delivery by webhook and email, SMTP settings | Done, see [Alerts](alerts.md) |
| G. [Organizations and members](decisions/0016-organizations-own-projects.md), settings pages, sample data, forgotten passwords | Done, see [First run](onboarding.md) |
| Everything else | See the parts below |

## Remaining parts

### B. SDK and adapters for Elysia v1 and NestJS

Done. Publishing to npm is left, which needs the project owner's account. See [ADR 0014](decisions/0014-serve-sdk-from-ingest.md).

### C. Routes and error fingerprinting

Done.

### D. Trace-deploy correlation and issue detection

Done.

### E. AI explains issues and cites evidence

Done. Measuring with the real Claude is left, which needs the project owner's API key. The steps are in [AI explanations](explanations.md).

### F. Alerts

Done.

### G. Settings and the rest of the first run

Done. Someone who has never seen the system still has to follow the screens before Midway.

### H. Evaluation

- SDK overhead with k6 (a rough measurement while building the SDK, on a route that does almost nothing: the median grew by at most 0.3 ms, but peak throughput at full CPU dropped to about a third. For Elysia, CPU per request is in [adapters](adapters.md#what-it-costs). In NestJS with a guard, a pipe, an interceptor and two services, a request costs 0.2 ms more CPU on Bun and 0.25 ms on Node.js), how much the receiver can take, and time to find a cause compared with logs
- Done when the tables and charts can go into chapter 4, with steps to repeat them

## Order

```mermaid
flowchart LR
  F0[Foundation] --> A[A sampling, done]
  F0 --> B[B adapters, done]
  F0 --> C[C routes and errors, done]
  F0 --> D[D deploys and issues, done]
  F0 --> F[F alerts, done]
  F0 --> G[G settings and organizations, done]
  D --> E[E AI, done]
  G --> E
  A --> H[H evaluation]
  B --> H
  D --> H
```

All three Deep Tech parts and the adapters that set us apart from competitors are done in A, B, C and D. What is left before the exam is H.

## Places several parts touch at once

- `apps/web/src/server/app.ts`: each part edits its own line. Merge `main` often.
- The `issue` table: every detector writes through `saveIssues`, and the web app changes status through `setIssueStatus`. Error grouping writes the `error` kind. The other kinds belong to `detect-issues`.
- Migrations: whoever merges later creates a new file with `bun run db:generate` after pulling the latest `main`.
