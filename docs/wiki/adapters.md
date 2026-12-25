# Framework adapters

An adapter gives spans three shared attributes. Everything else follows the OpenTelemetry semantic conventions. The pages don't know any framework by name, so a new framework needs no UI change.

| Attribute | Example | Meaning |
| --- | --- | --- |
| `fw.name` | `nestjs` | The framework ID. Unknown names are shown as sent |
| `fw.layer` | `guard` | The shared layer, one of `LAYERS` in `packages/semantics` |
| `fw.native` | `beforeHandle` | What the framework itself calls this step |

The names each framework uses are in `NATIVE` in `packages/semantics/src/frameworks.ts`, shown on the Connect page.

## Two levels of connecting

1. **With an adapter.** Elysia v1, NestJS 11 to 12 and Hono 4 to 5 get every step, including guards, pipes, providers and the time of each hook. Each has an adapter of its own that knows how it works inside, not one that is shared. Which frameworks comes from the project owner: [the first two](../sources/2026-12-25-adapter-scope.md), then [Hono](../sources/2026-12-26-hono-adapter.md)
2. **Without an adapter.** An app with standard OpenTelemetry gets the layers its instrumentation reports. `packages/core/src/infer-layer.ts` reads `express.type`, `fastify.type`, `nestjs.type`, `koa.type` and others

## Usage

```ts
// @vitthas/elysia, before the first route
new Elysia().use(vitthas())

// @vitthas/nestjs, in the root module
@Module({ imports: [VitthasModule.forRoot()] })

// @vitthas/hono, where the app is made
const app = vitthas(new Hono())
```

Nothing has to be passed in. The adapter reads the standard OpenTelemetry variables from `.env`, the same ones the Connect page gives to copy. The values that can be overridden are in `packages/sdk/src/options.ts`.

NestJS finds every provider on its own. Elysia and Hono have no service classes, so users wrap theirs with `traceService(OrderService)`. Background jobs outside NestJS use `traceJob(name, run)`.

## How it works inside

| Part | Job |
| --- | --- |
| `packages/sdk` | Starts OpenTelemetry, creates steps, records errors, times database and outgoing HTTP calls, removes personal data, sends OTLP |
| `packages/sdk-elysia` | Turns the events of Elysia's `.trace()` into steps |
| `packages/sdk-nestjs` | Wraps guards, pipes and interceptors at NestJS's central call sites, so it works with both Express and Fastify |
| `packages/sdk-hono` | Asks the app's router and times the functions that it finds. Nothing is added to the app |

### Hono

Hono has one kind of function for everything, and its middleware calls the next function itself. That decides most of the adapter.

- Middleware is two steps, before `next()` and after it, so no step counts the time of the functions behind it. The second one is only sent when it took time, failed or called something
- Hono sees a function with fewer than two parameters as a handler, and so do we. The name of a middleware says if it is a guard, as in Express
- What an error means is known once `onError` has answered, so a step that failed waits for the status of the answer. An error that becomes a 404 is not a failure
- An app inside another with its own `onError` answers its errors itself, and nothing outside it sees them. They are read from the context
- A validator has no name and only tells what it checks when that is right. It is called `validator` until the first request that passes it, then `validate json` or another part

### Databases

These databases show up without any setup, and so do ORMs built on them, such as Drizzle and TypeORM.

| How | Library and lowest version |
| --- | --- |
| The library publishes through `diagnostics_channel` | `postgres` 4.0, `mysql2` 3.20, `ioredis` 5.11, `redis` 5.12 |
| OpenTelemetry instrumentation | `pg` |
| Wrapping Bun's client | `Bun.sql`, `Bun.redis` |

`bun:sqlite` and MongoDB don't show up yet. Their time counts in the layer that calls them. In Elysia, a service can be wrapped with `traceService()`.

Rules that are on purpose and not obvious from the code:

- Small steps that end within 1 ms, don't fail and call nothing else are not sent. This only covers providers, body parsing and middleware without a name
- Steps go at most 100 deep. A loop that calls itself, such as polling with `setTimeout`, puts every round inside the one before it, and would fill the memory
- An error records its deepest cause, but the stack is joined up to the app's own code. A 4xx response the app meant to send is not an error
- Express and NestJS don't say which middleware checks permissions, so we go by its name. The `layers` option corrects it
- In an app that already sets up OpenTelemetry, the SDK only adds framework steps, and sends them where the app already sends

## Requirements

- Bun comes first, and it must also run on supported Node.js versions (22.15 and later, as OpenTelemetry requires). Parts that use Bun's API have to skip themselves without Bun
- The only dependencies are OpenTelemetry and `packages/semantics`, because it is installed in users' apps. `scripts/pack-sdk.ts` fails if any other gets in
- If the SDK fails or the destination doesn't answer, the app must not slow down or break. Code that runs inside the app's calls goes through `safely()` in `packages/sdk`, so a mistake in it costs one measurement and nothing else
- An app answers the same with and without the SDK, byte for byte, and its errors reach it as they were thrown
- Bodies, headers, query strings and values in SQL are never collected. `packages/sdk/src/processor.ts` only sends attributes on its list
- Every trace is sent. The SDK doesn't sample, because the receiver decides. See [ADR 0004](decisions/0004-count-every-request.md)
- Tests with the real frameworks check the layers and order of spans on both Bun and Node.js

## Changing the SDK

The SDK has its own version, `SDK_VERSION` in `packages/semantics/src/sdk.ts`, for both adapters together. A published version never changes, because apps lock the file by its checksum.

- The first change after a release raises `SDK_VERSION`. Later changes keep that number until it is published. Forgetting it fails the build of `ingest` with a message that says so. A new version of tsdown or OpenTelemetry counts as a change too, when it ends up in the package
- `bun run sdk:keep` adds the current version to `packages/sdk/published`, right before a release. See [Release a version](development.md#release-a-version)
- Never edit or delete a file in that folder. The release checks it against the previous tag
- The receiver must keep accepting what older SDKs send, because apps update on their own time

The reasons are in [ADR 0020](decisions/0020-keep-every-sdk-file.md).

## Adding an adapter

1. Create `packages/sdk-<framework>` that calls `start()` and creates steps with `startStep()` from `packages/sdk`
2. Write a real app in `tests/app.ts` and compare the `outline` you get from `launchTracedApp()` in `packages/testing`
3. Add its ID to `ADAPTERS` in `packages/semantics/src/sdk.ts`. TypeScript then points to where `snippets.ts` needs example code

How the SDK reaches users is in [ADR 0014](decisions/0014-serve-sdk-from-ingest.md).
