# Contracts between the parts

The parts can be built at the same time because they only talk through the contracts on this page. To change one, change it here and tell the parts that use it.

| Contract | Where | Written by | Read by |
| --- | --- | --- | --- |
| `fw.*` attributes and layers | `packages/semantics` | SDK and adapters | `ingest` |
| OTLP/HTTP with the `x-vitthas-key` header | `apps/ingest/src/app.ts` | SDK, simulator, any app | `ingest` |
| SDK packages at `GET /sdk/<file>` | `packages/semantics/src/sdk.ts` | `scripts/pack-sdk.ts` when `ingest` is built, and older versions from `packages/sdk/published` | The connect page, the user's app |
| `POST /v1/deploys` | `ReportDeployInputSchema` in `packages/contracts` | The user's CI | `ingest` |
| Telemetry tables | `packages/clickhouse/migrations` | `ingest` only | `web`, `worker` |
| Metadata tables | `packages/postgres/src/schema` | `web`, `worker` | Every process |
| Which traces to keep, `decideSampling` | `packages/core/src/sampling.ts` | `packages/core` | `ingest`. The preview in `apps/web/src/server/queries/sampling.ts` has to use the same rules |
| `Job` for background work | `apps/worker/src/job.ts` | `apps/worker/src/jobs` | The scheduler |
| `saveIssues` saves issues and opens them again | `apps/worker/src/issues.ts` | Every detector | The `issue` table |
| `setIssueStatus` when a person changes the status | `apps/web/src/server/queries/issues.ts` | `/errors`, `/issues` | The `issue` table |
| `compareDeploy`, the effect of a deploy on every route | `packages/clickhouse/src/compare-deploy.ts` | `packages/clickhouse` | `web`, `worker` |
| Which requests are health checks, `isCounted`, `isHealthCheck` and `healthChecksOf` | `packages/clickhouse/src/health-checks.ts` | The settings page of the project, in `project.health_check_paths` | Every query in `web`, `worker` and `packages/alerts` that counts requests |
| `Detector` | `apps/worker/src/detect/finding.ts` | `apps/worker/src/detect` | `detect-issues` |
| `measureAlert` and `incidentsOf`, the value and the incidents of a rule | `packages/alerts/src/measure.ts`, `packages/core/src/alert.ts` | `packages/alerts`, `packages/core` | `web` to look back, `worker` to send alerts |
| Alert messages, `AlertNoticeSchema` and `AlertWebhookSchema` | `packages/contracts/src/alert.ts` | `worker` | The `notification_delivery` table, the user's webhook |
| `listDeployments` | `packages/postgres/src/deployments.ts` | `packages/postgres` | `web`, `worker` |
| Evidence of an issue, `EvidenceSchema` | `packages/contracts/src/issue.ts` | Detectors | Pages, AI |
| The guards `user`, `admin`, `organization`, `project` | `apps/web/src/server/guards.ts` | `apps/web/src/server/guards.ts` | Every module of the API |
| Sample projects, `project.sample` | `packages/postgres/src/schema/project.ts` | `web` sets `preparing`, the `prepare-samples` job sets `ready` | Pages |
| `explain` asks the AI and checks the answer against the evidence | `packages/ai/src/explain.ts` | `packages/ai` | The `explain-issues` job |
| Requests and results of explanations, `issue_explanation` | `packages/postgres/src/schema/issue.ts` | `web` creates the request, `worker` writes the result | The issue and error pages |
| Settings of the instance and of organizations, `createSettings` | `packages/postgres/src/settings.ts` | The settings pages | `web`, `worker` |
| The AI connection of an organization, `AiSetting` | `packages/contracts/src/ai-setting.ts` | `/settings/ai` | `web`, `worker` |
| The API of the web app | `packages/contracts` and `apps/web/src/server` | `apps/web/src/server` | `apps/web/src/lib/api.ts` |

## Add an endpoint

1. Write a module in `apps/web/src/server/modules` and add it to `app.ts`. The shapes of the request and the response are in `packages/contracts`.
2. Write the query in `apps/web/src/server/queries`. It returns what the schema in `packages/contracts` describes.
3. Add a test to `app.integration.test.ts` or a file next to it. Use `createTestDatabases()`, `createTestProject()`, `requestSpan()` and `storeTraces()` from `packages/testing`. `startIngest()` sends through the real receiver, and `startAiServer()` stands in for an AI provider.
4. Look at the page with the data of `bun run seed`.

## Permissions

Put a guard on the route and nothing else has to check again.

- `{ project: true }` for `/projects/:project/...` gives `project` and `role`. People outside the organization get a 404.
- `{ organization: 'member' }` or `'owner'` for `/organizations/:organization/...` gives `organizationId` and `role`.
- `{ admin: true }` is for settings of the whole instance. Never use it to open the data of an organization.
- A query that takes the id of something else, such as an issue or a rule, always filters by `project.id` as well.

## Add a settings section

1. Declare the setting in `packages/contracts` with its scope: `organization` when each team decides for itself, `instance` when every organization shares it. For example, `export const SmtpSetting = { scope: 'instance', key: 'smtp', schema: z.object({ ... }) } as const`.
2. Write a module.
   - `organization`: at `/api/organizations/:organization/<name>` with the guard `{ organization: 'owner' }`. Read and write through `context.settings.of(organizationId)`.
   - `instance`: at `/api/settings/<name>` with the guard `{ admin: true }`. Read and write through `context.settings`.

   Both encrypt the whole value. `GET` never returns a secret, only whether there is one. A secret left empty when saving keeps the old one.
3. Add a line to `apps/web/src/features/settings/sections.ts` with `only: 'owner'` or `only: 'admin'`, and create `routes/_app/settings.<name>.tsx` with `staticData: { worksWithoutData: true }`.
4. The worker reads the same value from `context.settings` in its `JobContext`. It gets `null` when nothing is set.

## Write telemetry

`clickhouse.insert(table, rows, { token })`. The same token means the same batch, which the database accepts once. Use it when a write may be retried. Without a token every call is a new batch.

## Rules for background jobs

- A job can run again without repeating its effect, because the worker may stop halfway.
- Do not keep a cursor on the time of the data. It would skip traces that arrive late or are sent afterwards. Read the recent window again and upsert.
- There is one worker, and a job never runs twice at the same time.
- Deleting a project or an organization only deletes it from PostgreSQL. The `remove-deleted-telemetry` job deletes the telemetry within about ten minutes, because the app may keep sending for a while.
- A job that waits a long time passes `context.signal` to whatever it waits for. Otherwise `worker` cannot stop in the time Docker gives it.
- One call of `saveIssues` never has the same project and fingerprint twice. PostgreSQL would reject the whole batch.
