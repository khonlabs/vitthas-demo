# Local development

You need Bun 1.5 and Docker.

```sh
bun install
bun run dev     # http://localhost:3000, and the OTLP receiver on port 4318
bun run seed    # in another terminal, after creating the first account: 3 sample systems in the first organization
```

`bun run seed --live` keeps sending data, for pages that need to show data coming in. The simulated data has problems on purpose, such as an N+1 after a deploy and a new error. See `packages/simulator/src/scenarios`.

`bun run infra` also starts a Redis, only for the tests of the SDK with BullMQ. Vitthas itself does not use it.

The databases of `bun run dev` are called `vitthas-dev`, apart from a system installed with `docker-compose.yml`. Start over with `docker compose -p vitthas-dev down --volumes`.

## Tests

| Kind | Where | Use it for |
| --- | --- | --- |
| Unit | `*.test.ts` next to the code | Logic without I/O, mostly `packages/core` |
| Integration | `*.integration.test.ts` | Queries, migrations and the API. Each file gets its own databases from `createTestDatabases()`, so files can run at the same time |
| Real app with the SDK | `packages/sdk*/tests` | `launchTracedApp()` runs an app as its own process on Bun or Node.js and returns the steps it sent |
| Whole system | `tests/e2e` | The first install, with the real Docker images and a real browser |

`bun run load-test` runs the real receiver with temporary databases, and proves that the numbers don't change with sampling and that memory has a ceiling. The latest results are in [Tail-based sampling](sampling.md). Run it again when you change `apps/ingest`.

`bun run eval:fingerprint` measures how accurate error grouping is. [Error grouping](error-grouping.md) explains how to add samples. `bun run eval:regressions` measures how well routes that got worse after a deploy are found. It takes about three minutes and needs `bun run infra`. `bun run eval:explanations` measures that AI explanations don't make things up. [AI explanations](explanations.md) explains how to ask a model again.

The experiments of chapter 4 are in `evaluation`. They take 16 to 45 minutes each on an idle machine. [Evaluation](evaluation.md) says when to run which.

## Changing a schema

- PostgreSQL: edit `packages/postgres/src/schema`, then `bun run db:generate`. If it asks whether something was renamed or created and there is no prompt to answer, see [stack notes](stack-notes.md)
- ClickHouse: add the next SQL file in `packages/clickhouse/migrations`, then `bun run migrate` and `bun run ch:generate`
- Update the [ER diagram](../design/er-diagram.md) to match, then run `bun run docs:check`

## Release a version

Publishing is public and cannot be taken back, so ask the owner of the project first.

1. Run `bun run sdk:keep`. If it adds files to `packages/sdk/published`, merge them into `main`. The workflow stops when they are missing
2. Push a tag on `main`

   ```sh
   git tag v1.2.3
   git push origin v1.2.3
   ```

`.github/workflows/release.yml` repeats the CI checks, publishes the image to `ghcr.io`, installs it on Intel and ARM, and creates the release with its `docker-compose.yml` and `env.example`. A tag with a suffix, such as `v0.2.0-rc.1`, becomes a pre-release and does not reach people who install the latest version. The reasons are in [ADR 0019](decisions/0019-publish-one-compose-file.md).

Some installations deploy `docker-compose.yml` straight from `main`, with the last published image. When a change to that file needs a new image, publish a version right after merging it.

If the install job cannot pull the image, the package is still private. An owner of the organization makes it public in the package settings on GitHub, then re-runs that job.
