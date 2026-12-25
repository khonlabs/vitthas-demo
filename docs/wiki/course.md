# Course and thesis requirements

The original is the [project brief](../sources/2026-12-22-project-brief.md). This page says where the proof for each requirement is.

| Requirement | Proof | Status |
| --- | --- | --- |
| UML and ER diagrams before coding | [Design documents](../design/README.md) | Complete. Still has to be imported into StarUML or Astah |
| Deep Tech really used in the system | The table in the [overview](overview.md) | See the [plan](plan.md) |
| No NoSQL in place of an RDB | PostgreSQL with foreign keys holds all metadata. ClickHouse only holds telemetry | Done |
| Install with one Docker Compose command | `docker-compose.yml` and `tests/e2e/first-run.test.ts` | Done |
| Tail-based Sampling is measurable | Load test results in [Tail-based sampling](sampling.md) and `bun run load-test` | Done |
| Error Fingerprinting is measurable | The accuracy table against 6 methods in [Error grouping](error-grouping.md) and `bun run eval:fingerprint` | Done |
| Trace-Deploy Correlation is measurable | The table against fixed thresholds in [Issue detection](detection.md) and `bun run eval:regressions` | Done on simulated systems |
| Measure the SDK's overhead | Tables with confidence intervals against standard OpenTelemetry in [Evaluation](evaluation.md), and `bun run eval:overhead` | Done |
| Measure whether a cause is found faster than with logs | The [study guide](../../evaluation/root-cause/README.md) and its tools | Ready to run. Needs 12 to 16 participants |

The thesis is written in Thai. The system and its documents are in English, so screenshots and terms in the thesis need a Thai caption or explanation.

## What the thesis has to change

The stack differs from what was first written. If chapter 1 or 2 mentions any of these, update it.

- It runs on Bun and not Node.js (the SDK runs on both). It uses Bun workspaces and not pnpm with Turborepo
- It receives OTLP and does tail-based sampling itself. The OpenTelemetry Collector is optional. See [ADR 0003](decisions/0003-otlp-without-collector.md)
- Objective 2 changed from Express, Fastify and NestJS to ElysiaJS v1 and NestJS. See the [instruction](../sources/2026-12-25-adapter-scope.md)
- Charts are our own and not ECharts, and tests use `bun test` and not Vitest

## Schedule

- End of January 2027, Midway: the first 3 chapters and a demo of key functions
- February 2027: query API, dashboard, alerts
- March 2027: testing, evaluation, the complete thesis and the final defense
