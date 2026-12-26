# Product overview

Vitthas tells small teams without DevOps why their backend broke. It knows the steps of the framework, not just HTTP and the database. The original brief is in the [raw sources](../sources/2026-12-22-project-brief.md).

## Product principles

- **Works right away.** One command installs it. An app with only standard OpenTelemetry can connect, and an adapter adds more detail.
- **Answers before data.** Every page starts with a measured conclusion, then gives the charts and lists to check it.
- **Numbers you can trust.** They always count every request, no matter how many traces sampling keeps. Health checks are the only ones left out, and pages say how many.
- **Say so when we don't know.** Too little data, or something not computed yet, must never look like all is well.

## Where the Deep Tech is

| Technology | How it works | Code |
| --- | --- | --- |
| Tail-based Sampling | Waits for the complete trace, then decides by what really happened: failed, slow, or picked at random. Every request is still counted. [Details and test results](sampling.md) | `apps/ingest/src/pipeline`, `packages/core/src/sampling.ts` |
| Trace-Deploy Correlation | Ties each trace to the version it ran on, compares the same route before and after a deploy by layer with confidence intervals, checks that the change came at that moment, and names the deploy a new error came from. See [Issue detection](detection.md) | `packages/clickhouse/src/compare-deploy.ts`, `packages/core/src/compare.ts`, `packages/core/src/abrupt-change.ts`, `apps/worker/src/detect`, `apps/worker/src/suspect-deploy.ts` |
| Error Fingerprinting | Groups the same error by its type, its message without the parts that change, and the app function where it happened. See [Error grouping](error-grouping.md) | `packages/core/src/fingerprint.ts`, `apps/worker/src/jobs/group-errors.ts` |

The status of each part is in the [plan](plan.md).

## Glossary

| Term | Meaning in this system |
| --- | --- |
| Organization | One team. Members see all of its projects and outsiders see none. A person can be in several. See [ADR 0016](decisions/0016-organizations-own-projects.md) |
| Owner, member | Roles in one organization. Owners invite and remove people, rename it, and delete it or its projects. Otherwise they can do the same things |
| Admin | The person who installed Vitthas. Manages settings that all organizations share and creates password reset links |
| Project | A group of services that work together. They share a set of API keys, so a trace can cross services |
| Service | One app, by its `service.name`. Vitthas finds it in traces, with no registration |
| Service map | The services of a project and which calls which, read from traces that were kept. Includes the data stores each one uses |
| Request | One entry span: an HTTP request or a job that one service received. Pages only count the ones that start a trace |
| Health check | A request from a machine that only asks whether a service is up. Kept, but not counted with the other requests. Each project lists its paths. See [ADR 0021](decisions/0021-hide-health-checks-when-reading.md) |
| Layer | A shared step that every framework maps to, such as `guard`, `handler` or `db` |
| Native name | What a framework itself calls that step, such as `beforeHandle` |
| Self time | The time of a span that is not inside its child spans. All layers add up to the time of the request |
| Issue | Something wrong that Vitthas found, with evidence. Covers grouped errors and performance problems |
