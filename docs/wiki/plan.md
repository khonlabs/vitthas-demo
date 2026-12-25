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
| B. SDK and adapters for Elysia v1, NestJS and Hono, framework choice on the first-run page | Done, see [adapters](adapters.md) |
| Routes, errors and projects pages, error grouping with measured accuracy, reopening issues that happen again | Done, see [Error grouping](error-grouping.md) |
| Compare before and after a deploy, detectors for latency, error rate, repeated queries and slow external services, issues page | Done, see [Issue detection](detection.md) |
| E. AI explains issues and cites evidence, AI settings | Done, see [AI explanations](explanations.md) |
| F. Alert rules with a preview on past data, delivery by webhook and email, SMTP settings | Done, see [Alerts](alerts.md) |
| G. [Organizations and members](decisions/0016-organizations-own-projects.md), settings pages, sample data, forgotten passwords | Done, see [First run](onboarding.md) |
| H. SDK overhead, receiver capacity and detection on real apps measured, with tables and charts for chapter 4 | Done, see [Evaluation](evaluation.md) |
| H. The study that compares finding a cause with Vitthas and with logs | Ready to run, needs participants |
| Everything else | See the parts below |

## Remaining parts

### B. SDK and adapters for Elysia v1, NestJS and Hono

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

SDK overhead, what one receiver can take and detection on real apps are measured. The tables and charts for chapter 4 are ready, with steps to repeat them. See [Evaluation](evaluation.md).

Left is the study of how fast people find a cause compared with logs. Its data, tools and analysis are ready, but it needs 12 to 16 participants and someone to sit with them. The steps are in the [study guide](../../evaluation/root-cause/README.md).

Before the study, decide whether to fix how detection handles [external services](detection.md#what-it-cant-find-yet). It blames a deploy for a slow payment provider, and that is one of the four problems participants solve. The recordings hold the raw traces, so a fix needs no new recording.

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

All three Deep Tech parts and the adapters that set us apart from competitors are done in A, B, C and D. What is left before the exam is the study in H.

## Places several parts touch at once

- `apps/web/src/server/app.ts`: each part edits its own line. Merge `main` often.
- The `issue` table: every detector writes through `saveIssues`, and the web app changes status through `setIssueStatus`. Error grouping writes the `error` kind. The other kinds belong to `detect-issues`.
- Migrations: whoever merges later creates a new file with `bun run db:generate` after pulling the latest `main`.
