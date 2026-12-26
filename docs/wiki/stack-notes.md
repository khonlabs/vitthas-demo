# Stack notes

Behavior that was not what we expected and cost us time. The versions are in `package.json`, and the reasons for pinning them are in [ADR 0009](decisions/0009-pin-release-candidates.md).

## Bun 1.5

- Dependencies are kept apart per package, so a file at the root can't import another package's dependency. That is why scripts live in the `scripts` workspace
- `bun test --bail` skips `afterAll`, which leaves processes and containers started by tests behind. Don't use it with `tests/e2e`
- Bun reads `experimentalDecorators` from the `tsconfig.json` in the folder it runs in, not the folder of the file. A NestJS app has to be started from its own folder
- Methods of `Bun.RedisClient.prototype` can be replaced, but `configurable` is false. Wrapping them with `Object.defineProperty` has to keep the original attributes
- Errors from `Bun.sql` have no stack, so use the stack of the caller
- A query of `Bun.sql` or postgres.js is a `Promise` that starts at the first `.then()`. A part of a larger query must never start, so the SDK may only wait for one together with the app
- On Bun, a `.then`, `.catch` or `.finally` removes every async caller from the error's stack. Awaiting inside an async function keeps them. On Node.js it is the other way round: `.then` keeps them without adding a line of its own. The SDK does one on Bun and the other on Node.js
- Bun stacks have no class names and leave out functions that end with `return other()`. Messages differ from Node.js too, such as `undefined is not an object (evaluating 'a.b')`
- `toMatchObject` in `bun test` accepts any `Date` for a `Date`, so a wrong time passes. Compare times on their own with `toEqual`
- `Bun.Glob` doesn't support `/` inside braces
- `bun build` replaces `process.env.NODE_ENV` with `production` while it bundles, whatever it is when the app runs. Read it from a variable that holds `process.env` when the real value matters
- In an executable from `bun build --compile`, `process.argv[1]` is a path such as `/$bunfs/root/server`. Reading that file works and gives the bundled code
- `fetch` cuts a connection that is silent for 5 minutes, even with a longer `signal`. Turn that off with `timeout: false`, which the types don't know
- `Bun.serve` cuts requests that take more than 10 seconds to answer. `web` sets `idleTimeout: 60`, because testing an AI connection takes longer
- A package installed from a URL is locked by its checksum, in npm too. When the file behind the URL changes, a clean install stops with `Integrity check failed`. See [ADR 0020](decisions/0020-keep-every-sdk-file.md)
- Older versions fail in ways that look like our bugs. On 1.4.5 the NestJS test app stops with `undefined is not an object (evaluating 'descriptor.value')`. Check `bun --version` first

- In a Bun shell template, a line break starts a new command. Pass long commands as an array: `` $`docker ${args}` ``

## Elysia 2 RC

- Schemas and macros come before the handler: `.get('/path', { query }, handler)`. The version 1 docs have it the other way round
- `.onError(Error, ...)` also catches Elysia's own errors. Return `undefined` for `HTTPError` and `ElysiaError`
- A handler that returns `.then(genericFunction)` loses its type in Eden. Use `async` and `await`
- Eden turns text that looks like a date into a `Date`, so we set `parseDate: false`
- A handler that returns `null` sends an empty response. Eden reads it as `''` even though the type says `null`. Return an object, such as `{ saved: null }`
- Wildcard routes are not in the treaty type, so signing in and out uses `fetch` in `lib/api.ts`

## Elysia 1 (adapter only)

- Elysia reads the source of handlers and hooks to decide what code to write for a route, so a function around one of them has to show the same `toString()` and constructor. `.trace()` changes that code, see [ADR 0023](decisions/0023-wrap-elysia-instead-of-trace.md)
- `mapDerive` and `mapResolve` replace the context with a new object
- An error in `onRequest` gets an HTTP 200 response. That is how Elysia itself behaves
- With `aot: false`, Elysia ignores `.wrap()`, and answers 500 to a body that it cannot read
- In an app that signs its cookies, Elysia writes `await` into the code of every route that has a hook. When nothing on the route is async, that code does not compile and Elysia ends the process at the first request, also without the SDK
- `precompile: true` changes more than the time of compiling. Some wrong inputs get a 500 in place of a 422, so the SDK never turns it on or off
- Up to 1.4.20, a constant answer whose route has a parser, a `transform`, a `beforeHandle` and an `afterHandle` skips all of them, and its schemas too
- Older versions export fewer classes, such as no `InvalidFileType` in 1.4.10, and make `fetch` a function that replaces itself in place of a getter
- `request.url` is no address when the caller sends no `Host`, as old load balancers do with HTTP/1.0, or a wrong one. Elysia still answers, so never pass it to `new URL()`

## NestJS (adapter only)

- A class that NestJS injects has to be imported as a value. With `import type` the app still compiles, then fails to start because the type is gone at run time
- Decorators store their data on the function. After wrapping a method, copy its metadata, or its route disappears
- Function middleware is wrapped in a class with a random name. Read the name at `MiddlewareBuilder.apply`
- A middleware class may have no `use` on its prototype, because `use = (req, res, next) => {}` is made with every instance. `ClsMiddleware` of nestjs-cls is one. Ask `isMiddlewareClass` of NestJS whether something is a class, and never call it as a function
- A guard, pipe, interceptor or filter can be any object, even one without a `constructor`
- `mixin()` gives a class a random name on every start, so `AuthGuard('jwt')` never has the same name twice. The source of the class still has the written one
- NestJS leaves filters out for GraphQL fields, unless `fieldResolverEnhancers` has them. An error of a field goes straight into the answer, which has status 200
- NestJS before 12.0.4 cannot carry metadata over TCP, Redis and the like, so the service that answers gets a trace of its own
- A TypeORM repository keeps its entity class in a property, and other clients keep callbacks and listeners. Replacing one of those breaks the library, often in a place far away
- Pass a method on before it is wrapped, as in `emitter.on('paid', this.send)` in a constructor, and `emitter.off` does not find it later. So wrap a class before anything is created from it
- BullMQ asks `opts.telemetry` for a tracer when it adds a job, and saves what `getMetadata` returns with the job. `bullmq-otel` uses the same format
- BullMQ 6 needs `ioredis` next to it. Without it, the app uses a whole CPU and says nothing

## Hono (adapter only)

- `response.status` of `@hono/node-server` before 1.19 builds the real `Response`, and the answer then has other headers. It is kept with what it was made from under a symbol named `cache`, which `packages/sdk-hono/src/status.ts` reads
- An app with its own `onError` that is added with `app.route()` gets its handlers wrapped in functions without a name. The original is in `__COMPOSED_HANDLER`
- `next()` can be called without waiting for it, twice, or after the answer was sent, as `timeout()` does. The functions behind it then run on after the request has ended
- A second `.then` on the promise of `next()` cuts the list of callers off an error on Bun. Return the promise that was chained
- Hono 5 only has ES modules. `app.mount()` became `mount()` in `hono/mount`, and `hono/bun` became the package `@hono/bun`

## TanStack Start

- An error from a loader that crosses from the server to the browser only keeps its `message`. `src/start.ts` registers a converter for `ApiError`
- A page whose query fails while hydrating logs a "concurrent rendering" message in the console. The page still works
- Vite needs `optimizeDeps.exclude: ['bun']`, or it can't find the builtin in dev
- Loaders of a parent and a child route start together. Redirecting to the right project is therefore in `beforeLoad` of `_app`, or child pages would fetch before the project is known
- The static handler of srvx doesn't send `Cache-Control`, so we have our own `apps/web/src/main.ts`

## React Compiler

- It runs as Rust code from `oxc-transform-react`, turned on with `compiler` in `apps/web/vite.config.ts`. The React plugin still calls this experimental. If a release breaks it, remove the option and the app works the same, only with more rendering
- A component it can't compile is skipped, not broken. The build prints a warning with the reason, because `logDiagnostics` is on
- It reuses a result until its inputs change. A helper that reads the clock keeps its first answer, and there is no warning for it. That is why times such as "5m ago" go through `<Ago>`
- Only the code for the browser is compiled. The server renders each page once, so there is nothing to reuse
- The JavaScript grew from 487 to 551 KB compressed, over all pages. Moving through a trace of 1,000 steps with the arrow keys went from 90 to 72 ms for each key
- It skips every component that uses `useVirtualizer` or `useWindowVirtualizer` from TanStack Virtual, because their result changes without React knowing. The timeline is the only long list and all its rows have the same height, so it uses our own `useVisibleRows`. If a list with rows of different heights comes along, TanStack Virtual is worth the exception
- TanStack Table 9 and TanStack Form compile. Table 8 did not

## TanStack Table 9

- The result of `useAppTable` changes with its data and state, but rows, columns and headers keep their identity. The compiler skips a component that only gets one of those, and it then shows an old sorting. Read values such as `column.getIsSorted()` where the table itself is a prop, and pass them down
- `data` needs the same fallback every time. A new `[]` on each render builds every row again
- Only registered features and functions are in the bundle, so a new filter or sort function also has to be added in `data-table.tsx`

## TanStack Form

- `isDefaultValue` compares with the values from when the form last changed. New `defaultValues` alone don't update it, so a form that stays open after saving calls `formApi.reset(value)`

## Better Auth

- It works with Drizzle's relations v2 through the adapter. The database creates IDs with `generateId: false`
- It only checks the origin on its own routes, and turns the check off when `NODE_ENV=test`. The whole API uses `apps/web/src/server/origin.ts` instead
- Never set `allowedHosts: ['*']`, because it lets anyone fake the host
- Changing the secret ends every session. Our invite links are signed with the same one, so they stop working too

## Drizzle v1 RC

- Use `snakeCase.table` and `defineRelations`. Conditions are objects: `where: { projectId }`
- `getSQLType()` of an array column returns the type of its members. `column.dimensions` tells whether it is an array
- `defaultNow()` uses the database clock. To compare with the time of the process, insert `new Date()` yourself, or a new row can seem to be in the future
- `drizzle-kit generate` asks whether something was renamed or created. Without a terminal it ends with `missing_hints`. Answer with `--hints '<json>'` as the message says
- A condition whose value is `undefined` makes the query fail and is not skipped. Add it with `...(value && { value })` or `value ?? EmptyFilter`

## AI SDK 7

- `Output.object` of an `openai-compatible` provider only enforces the schema with `supportsStructuredOutputs: true`. Without it, the schema is just a request in the prompt
- Models the library doesn't know yet get a short `max_tokens`, so answers are cut off halfway. We set `maxOutputTokens` in `connectModel`
- Warnings are printed straight to `console`. Turn them off with `globalThis.AI_SDK_LOG_WARNINGS = false`

## ClickHouse and hypequery

- hypequery logs every query by default. We turn that off in `packages/clickhouse`
- It can't insert in batches, so the writer uses `@clickhouse/client` directly
- Times in a query have to go through `instant(ms)`, or the type doesn't match `DateTime64`
- Nested SQL is written with `compiled` and `param` from `packages/clickhouse`. hypequery's `rawQuery` is deprecated
- ClickHouse 26 turns `async_insert` on by default. We batch ourselves, so the write command turns it off
- A table with `non_replicated_deduplication_window` drops batches with the same content when no token is sent, so our `insert` always creates one
- Text cut in the middle of an emoji becomes JSON that ClickHouse rejects, together with the whole batch. `input_format_json_throw_on_bad_escape_sequence: 0` fixes it
- `SimpleAggregateFunction(max, Tuple(...))` compares by the first field of the tuple. With the time first, it returns the whole row of the latest event. Renaming a field means changing the view too
- A column from a CTE in hypequery has to be selected with `rawAs('cte.column', 'column')`, or its type is unknown
- `in` with an empty list gives no rows in hypequery and `notIn` gives all of them, so no special case is needed
- Query text is in `attributes`, which is slow to read. Count from the small columns first, then join only the rows that qualify. This is much faster
- Writing hundreds of single traces at once makes ClickHouse drop connections, so tests write in batches with `storeTraces`
- `intDiv` rounds negative values toward zero, so data from before the range lands in the first bucket. Use `slotOf` in `queries/window.ts`
- `quantileTDigestResample` returns `null` for periods without data when read as JSON, which gives the trend of every route in one query
- The `configs` section of `docker-compose.yml` lowers the memory use of ClickHouse and turns off its system logs, to fit a small machine
- Compose does not recreate a container when only the `content` of a config changes. The ClickHouse config is therefore also a label of the service, because a changed label does recreate it
- With both `build` and `image`, Compose pulls the image before it thinks of building. `docker-compose.override.yml` sets `pull_policy: build`, so a clone always runs its own code

## dagre

- It gives the center of a node, not its corner, and `width` and `height` of the whole graph are on `graph.graph()` after `layout`
- The points of an edge are the border of the first node, one point between every two columns, one in each column that the edge only passes, and the border of the last node. A curve through all of them wobbles, so `map-layout.ts` only uses the points inside columns
- Adding a dependency while the dev server runs makes Vite bundle the dependencies again. The first page load after that can log "Invalid hook call", because it has two copies of React. Reload the page

## resvg

- It draws the letter after a Thai sara am (ำ) on top of it. The charts of the evaluation write it as its two parts

## Browser

- `navigator.clipboard` only exists over HTTPS and on `localhost`, so people who open the app by IP don't have it. Every copy button uses `useCopy`, which has a fallback

## Docker

- Database images start a temporary server during their first setup. A health check has to connect over TCP or by host name, or `migrate` starts too early
- Don't set `ulimits.nofile`. Machines with a lower limit can't start the container

## Reading files

- Reading many small files with `node:fs/promises` or a callback takes 5 to 15 times the CPU of `readFileSync`, on Bun and Node.js. For 1,000 files that is 160 ms against 10 ms on Node.js, so waiting for the disk costs less than not waiting

## OpenTelemetry for Node.js

- The SDK batches spans and sends them every 5 seconds, counted separately in each service. Parts of one trace can arrive up to 5 seconds apart even if they ended together
- The OTLP exporter only retries on 429, 502, 503 and 504. A 500 makes it drop the batch
- `@opentelemetry/auto-instrumentations-node/register` catches SIGTERM without ending the process. Test apps have to be stopped with SIGKILL
- It works on Bun with `bun --preload @opentelemetry/auto-instrumentations-node/register`, and shows all Express layers
- The `pg` instrumentation records a generic exception message. The database's real message is in the span status
- `Date.now()` in SDK 3 only has 1 ms precision, so short steps sort wrongly. We set the start time ourselves in `packages/sdk/src/clock.ts`
- `recordException` uses `error.code` as `exception.type` when there is one, so a PostgreSQL error has the type `23505` and not `DatabaseError`
- A function that does `return promise` without `await` is missing from V8 stacks
- Express 5 calls the `listen` callback with an error when the port is taken. It doesn't throw

## TypeScript 7 and tsdown

- No `.d.ts` is created for files found through `node_modules`, even in the same workspace. That is why the adapters have `paths` in `tsconfig.json`

## Nodemailer

- It switches to STARTTLS by itself when the server supports it, and checks the certificate. An internal relay with a self-signed certificate therefore fails even if encryption was never asked for
- A bad certificate has the `code` `ESOCKET`, the same as a failed connection. The real cause is in `originalCode`

## bun check, bun lint and bun fmt

The settings of `bun lint` and `bun fmt` are in `bunfig.toml`.

- `bun check` needs a `tsconfig.json` where it starts, and the root has none. The `check` script in `package.json` names the folders, and `bun check` runs that script by itself
- `bun lint` can't turn on all rules of a plugin at once. The category `correctness` brings the accessibility rules, and the rules from other categories are listed one by one
- `bun lint` has no rules for CSS. A mistake in `styles.css` only shows up in the build or on the page
- `@typescript-eslint/no-useless-default-assignment` is wrong when the function gets its type from another function whose parameter has a default value. `bun check` knows that the parameter is optional
- `import/default` doesn't find the default export of a CommonJS package, so it is off. `bun check` checks the same thing
- `bun fmt` would pad every table in Markdown and format the originals in `docs/sources`, so `.md` files are skipped
