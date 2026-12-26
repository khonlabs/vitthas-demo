# @vitthas/elysia

Sends every step of an [Elysia](https://elysiajs.com) v1 app to Vitthas: hooks, guards, macros, schemas, handlers, streams, WebSocket messages, services, database queries and outgoing requests. Works on Bun and on Node.js 22.15 or later.

```ts
import { vitthas } from '@vitthas/elysia'
import { Elysia } from 'elysia'

new Elysia()
  .use(vitthas()) // first line, before every route
  .get('/', () => 'Hello')
  .listen(3000)
```

`vitthas()` reads the address and API key from the `.env` you copied from the Connect page, so there is nothing else to fill in.

## See the service layer

```ts
import { traceService } from '@vitthas/elysia'

export const orders = traceService({ find, create }, 'orders') // object
traceService(OrderService) // classes, including static methods
```

## Names of your steps

A step has the name of its function, so `onBeforeHandle(function checkStock() {})` shows as `checkStock`. Without one, it is called after its macro, what it adds to the context, or the `name` of its plugin.

## Background jobs

Jobs of `@elysiajs/cron` show up by themselves. Wrap others with `traceJob`.

```ts
import { traceJob } from '@vitthas/elysia'

new Worker('receipts', traceJob('receipts', async (job) => { /* ... */ }))
```

A process without a web server calls `startVitthas()` once first.

## Databases it sees by itself

`Bun.sql`, `Bun.redis`, `pg`, `postgres` 4, `mysql2` 3.20, `ioredis` 5.11 and `redis` 5.12 or later, plus ORMs built on them such as Drizzle and TypeORM. For other databases, wrap the service that calls them with `traceService`.

## The version of your app

Vitthas compares requests before and after each deploy, so it has to know when the code is new. The SDK finds out by itself:

- On Coolify, Railway, Render and Heroku, and in an app that runs from a git checkout, the version is the commit
- Anywhere else it is an ID made from the files of your app, such as `build a1b2c3d`. It changes with your JavaScript, TypeScript, `package.json` or lockfile. A deploy that only changes something else, such as `.env`, does not count as a new version

This works in a container or with `NODE_ENV=production`, so what you change on your own machine is not a deploy. To name a version yourself, set `OTEL_RESOURCE_ATTRIBUTES=service.version=...` with every deploy.

## Data it never collects

Bodies, headers, query strings, values in SQL and Redis keys never leave the app.
