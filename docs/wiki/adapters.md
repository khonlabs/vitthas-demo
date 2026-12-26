# Framework adapters

Every framework gets an adapter of its own, now and later. It follows that one framework as closely as it can and shows as much as it can, instead of one shared adapter that treats all frameworks alike. When two goals conflict, the first one in this list wins. They come from the [project owner](../sources/2026-12-26-adapter-goals.md).

1. **Correct and safe.** The app answers the same as without the SDK, and the SDK never stops it
2. **Fast.** The SDK takes little CPU and memory. [Evaluation](evaluation.md#sdk-overhead) has the numbers
3. **Detailed.** Every step that helps to find a cause is there

An adapter gives spans three shared attributes. Everything else follows the OpenTelemetry semantic conventions. The pages don't know any framework by name, so a new framework needs no UI change.

| Attribute | Example | Meaning |
| --- | --- | --- |
| `fw.name` | `nestjs` | The framework ID. Unknown names are shown as sent |
| `fw.layer` | `guard` | The shared layer, one of `LAYERS` in `packages/semantics` |
| `fw.native` | `beforeHandle` | What the framework itself calls this step |

Two more are optional. `fw.module` is the module or plugin a step comes from, such as `OrdersModule`. `fw.invalid` lists the declared fields that failed validation and the rules they broke, such as `body.amount: isInt`, and never the value.

The names each framework uses are in `NATIVE` in `packages/semantics/src/frameworks.ts`, shown on the Connect page.

## Two levels of connecting

1. **With an adapter.** Elysia v1, NestJS 11 to 12 and Hono 4 to 5 get every step, including guards, pipes, providers and the time of each hook. The project owner chose [the first two](../sources/2026-12-25-adapter-scope.md) and then [Hono](../sources/2026-12-26-hono-adapter.md)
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

### The version of the app

The SDK takes the first of these that it finds, so a deploy shows up without any setup. The reasons are in [ADR 0025](decisions/0025-version-from-the-code.md).

1. `version` or `service.version`, when the app sets it
2. The commit that the host deployed. `packages/sdk/src/version.ts` lists the hosts
3. The commit of the git checkout that the app runs from
4. An ID made from the files of the app, such as `build a1b2c3d`, in `packages/sdk/src/code-hash.ts`
5. The version in `package.json`

The third and fourth need a container or `NODE_ENV=production`, or every change on a developer's machine would look like a deploy.

What the ID is made from:

- JavaScript, TypeScript, `package.json` and the lockfile of the folder with the closest `package.json`, or of the whole monorepo. Without a `package.json` it is the folder of the file that was started, and an executable made with `bun build --compile` counts as one file
- Not `node_modules`, hidden folders other than `.next` and `.output`, or anything else that an app writes while it runs. A deploy that only changes settings, SQL files or other data is not seen, and neither is code outside that folder, such as `../shared/db.ts` without a workspace
- An app with more than 20,000 files or 100 MB of code next to it gets no ID and falls back to `package.json`, because it would have to wait

Reading happens once at the start and takes about 1 ms for a small app. An app with 1,000 more files of 4 KB started 14 ms later on Bun and 30 ms later on Node.js.

NestJS finds every provider on its own. Elysia and Hono have no service classes, so users wrap theirs with `traceService(OrderService)`. Background jobs outside NestJS use `traceJob(name, run)`.

## How it works inside

| Part | Job |
| --- | --- |
| `packages/sdk` | Starts OpenTelemetry, creates steps, records errors, times database and outgoing HTTP calls, removes personal data, sends OTLP |
| `packages/sdk-elysia` | Puts the functions that the app gives to Elysia inside ours, so Elysia itself runs unchanged. See [ADR 0023](decisions/0023-wrap-elysia-instead-of-trace.md) |
| `packages/sdk-nestjs` | Wraps what NestJS runs at its central call sites, so it works with both Express and Fastify, and with every kind of handler |
| `packages/sdk-hono` | Asks the app's router and times the functions that it finds. Nothing is added to the app |

### Elysia

| What | How it is seen |
| --- | --- |
| Hooks, `derive`, `resolve`, macros, parsers and handlers | Wrapped when the app adds a route, in `app.ts` and `hooks.ts`. One without a name of its own is called after its macro, what it adds, or its plugin, in `hook-names.ts` |
| Schemas, reading the body, cookies and turning the result into an answer | Elysia does these itself, so their time is what lies between two functions of the app, in `request.ts` |
| Streams | A step next to the handler from the first part to the last, in `stream.ts`. A `ReadableStream` that the app made itself is left alone |
| WebSocket messages and jobs of `@elysiajs/cron` | A trace of their own, in `background.ts`, because a connection can stay open for hours |

An answer that breaks its own response schema counts as an error of the app, although Elysia answers 422 as if the caller made it.

With the SDK on, Bun no longer answers constant routes by itself, as with any other hook in the app. They lose the `ETag` header that Bun adds, and `304` with it.

### NestJS

| What | Where it is wrapped |
| --- | --- |
| Controllers, providers and jobs from decorators | On their class, in `classes.ts`, right before NestJS creates anything |
| `useFactory`, `useValue` and `send = async () => {}` in a class | On the instance, in `instances.ts`, because there is no class to wrap |
| Guards, interceptors, pipes, filters and param decorators | Where NestJS calls them, in `enhancers.ts` and `middleware.ts` |
| Microservices, WebSocket gateways and GraphQL | The function NestJS builds for each handler, in `messages.ts` and `graphql.ts`, so the step or trace starts before the guards |
| `ClientProxy`, `ClientGrpc` and BullMQ queues | Where they send, in `clients.ts` and `queues.ts`. They pass the trace on, see [ADR 0022](decisions/0022-link-queued-work-but-measure-it-apart.md) |

`@nestjs/microservices`, `websockets` and `graphql` are not in every app, so `optional.ts` looks them up from where `@nestjs/core` is. Every GraphQL request has the same URL, so its operation is the route.

An object from a factory may be of any library. `source.ts` reads the source of its class to only replace functions where nobody can notice: not a class or callback that it was given, and not a method that it passes to `on()` and later to `off()`.

### Hono

Hono has one kind of function for everything, and its middleware calls the next function itself. That decides most of the adapter.

- Middleware is two steps, before `next()` and after it, so no step counts the time of the functions behind it. The second one is only sent when it took time, failed or called something
- Hono sees a function with fewer than two parameters as a handler, and so do we. The name of a middleware says if it is a guard, as in Express
- What an error means is known once `onError` has answered, so a step that failed waits for the status of the answer. An error that becomes a 404 is not a failure
- An app inside another with its own `onError` answers its errors itself, and nothing outside it sees them. They are read from the context
- A validator has no name and only tells what it checks when that is right. It is called `validator` until the first request that passes it, then `validate json` or another part
- What a stream does while it is sent shows under the handler that started it. The stream has no step of its own, because the app can make one in any way, and timing it would mean putting it inside another

### Databases

These databases show up without any setup, and so do ORMs built on them, such as Drizzle and TypeORM.

| How | Library and lowest version |
| --- | --- |
| The library publishes through `diagnostics_channel` | `postgres` 4.0, `mysql2` 3.20, `ioredis` 5.11, `redis` 5.12 |
| OpenTelemetry instrumentation | `pg` |
| Wrapping Bun's client | `Bun.sql`, `Bun.redis` |

`bun:sqlite` and MongoDB don't show up yet. Their time counts in the layer that calls them. In Elysia, a service can be wrapped with `traceService()`.

Rules that are on purpose and not obvious from the code:

- Small steps that end within 1 ms, don't fail and call nothing else are not sent. This only covers providers, fields of GraphQL, param decorators, body parsing, what Elysia does itself after the handler, opening and closing a WebSocket, and middleware without a name in NestJS. Their span is only made when something needs it, because an app has far more of these than of all other steps
- Steps go at most 100 deep. A loop that calls itself, such as polling with `setTimeout`, puts every round inside the one before it, and would fill the memory
- An error records its deepest cause, but the stack is joined up to the app's own code. What the caller got decides whether an error is one of the app: behind a 4xx it is not, even if the error itself says nothing. Elysia and Hono hold a failed step back until the answer is known for this, and the receiver [does the same](error-grouping.md) for every framework. `RpcException`, `WsException` and `GraphQLError` are no errors of the app either
- Outside HTTP there is no status, so a message fails when an error reaches the end and no filter for that kind of error caught it
- Express and NestJS don't say which middleware checks permissions, so we go by its name. The `layers` option corrects it
- In an app that already sets up OpenTelemetry, the SDK only adds framework steps, and sends them where the app already sends

## Requirements

- Bun comes first, and it must also run on supported Node.js versions (22.15 and later, as OpenTelemetry requires). Parts that use Bun's API have to skip themselves without Bun
- The only dependencies are OpenTelemetry and `packages/semantics`, because it is installed in users' apps. `scripts/pack-sdk.ts` fails if any other gets in
- If the SDK fails or the destination doesn't answer, the app must not slow down or break. Code that runs inside the app's calls goes through `safely()` in `packages/sdk`, so a mistake in it costs one measurement and nothing else
- An app answers the same with and without the SDK, byte for byte, and its errors reach it as they were thrown. An error keeps its list of callers, which `chain()` in `packages/sdk` takes care of, because `.then` cuts it on Bun
- Bodies, headers, query strings and values in SQL are never collected. `packages/sdk/src/processor.ts` only sends attributes on its list
- Every trace is sent. The SDK doesn't sample, because the receiver decides. See [ADR 0004](decisions/0004-count-every-request.md)
- Tests with the real frameworks check the layers and order of spans on both Bun and Node.js
- An adapter works with the oldest version that its `peerDependencies` allow. Only import what that version exports, or the app does not start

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
