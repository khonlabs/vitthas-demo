# @vitthas/hono

Sends every step of a [Hono](https://hono.dev) 4 or 5 app to Vitthas: middleware, guards, validators, handlers, services, database queries and outgoing requests. Works on Bun and on Node.js 22.15 or later.

```ts
import { vitthas } from '@vitthas/hono'
import { Hono } from 'hono'

const app = vitthas(new Hono())

app.get('/', (c) => c.text('Hello'))

export default app
```

`vitthas()` reads the address and API key from the `.env` you copied from the Connect page, so there is nothing else to fill in. It works with `new OpenAPIHono()` and other classes that extend `Hono` too. Wrap the app that gets the requests, not the ones you add to it with `app.route()`.

## Names in a trace

Functions show up with their own names, so give your middleware one.

```ts
app.use(async function checkSession(c, next) { /* ... */ })
```

A name such as `checkSession` or `requireAdmin` says that it is a guard. When the guess is wrong, say it yourself: `vitthas(new Hono(), { layers: { checkStock: 'middleware' } })`.

## See the service layer

```ts
import { traceService } from '@vitthas/hono'

export const orders = traceService({ find, create }, 'orders') // object
traceService(OrderService) // classes, including static methods
```

## Background jobs and WebSocket messages

```ts
import { traceJob } from '@vitthas/hono'

new Worker('receipts', traceJob('receipts', async (job) => { /* ... */ }))

app.get('/chat', upgradeWebSocket(() => ({
  onMessage: traceJob('chat message', (event, ws) => { /* ... */ }),
})))
```

A process without a web server calls `startVitthas()` once first.

## Databases it sees by itself

`Bun.sql`, `Bun.redis`, `pg`, `postgres` 4, `mysql2` 3.20, `ioredis` 5.11 and `redis` 5.12 or later, plus ORMs built on them such as Drizzle and TypeORM. For other databases, wrap the service that calls them with `traceService`.

## The version of your app

Vitthas compares requests before and after each deploy, so it has to know when the code is new. The SDK finds out by itself:

- On Coolify, Railway, Render and Heroku, and in an app that runs from a git checkout, the version is the commit
- Anywhere else it is an ID made from the files of your app, such as `build a1b2c3d`. It changes with your JavaScript, TypeScript, `package.json` or lockfile. A deploy that only changes something else, such as `.env`, does not count as a new version

This works in a container or with `NODE_ENV=production`, so what you change on your own machine is not a deploy. To name a version yourself, set `OTEL_RESOURCE_ATTRIBUTES=service.version=...` with every deploy.

## Together with @hono/otel

Remove `@hono/otel` when you add this. Both make a span for the request, so every request would have two.

## Data it never collects

Bodies, headers, query strings, values in SQL and Redis keys never leave the app.
