# @vitthas/nestjs

Sends every step of a [NestJS](https://nestjs.com) 11 or 12 app to Vitthas: middleware, guards, interceptors, pipes, exception filters, controllers, providers, database queries and outgoing requests. Works with Express and Fastify, on Bun and on Node.js 22.15 or later.

```ts
import { Module } from '@nestjs/common'
import { VitthasModule } from '@vitthas/nestjs'

@Module({
  imports: [VitthasModule.forRoot()],
})
export class AppModule {}
```

`forRoot()` reads the address and API key from the `.env` you copied from the Connect page, so there is nothing else to fill in. If `ConfigModule` loads your `.env`, put `ConfigModule` first.

Your code needs no changes. This also works for providers from `useFactory` and `useValue`, and for methods written as `send = async () => {}`.

## More than HTTP

| What | What you see |
| --- | --- |
| GraphQL | Every operation is its own route, such as `QUERY Feed`, with a step for each resolver |
| WebSocket gateways | A trace for every message, with its guards and pipes |
| Microservices and gRPC | A trace for every message. It continues the trace of the service that sent it, from NestJS 12.0.4 |
| BullMQ, `@Cron`, `@Interval`, `@Timeout`, `@OnEvent` and CQRS | A trace for every job, or a step when it runs inside a request. A job from a queue continues the trace of the request that added it |

A request that adds a job does not get slower or fail because of the job. Its time and errors count for the job alone.

When `ValidationPipe` rejects a request, the pipe says which fields were wrong and which rules they broke, such as `body.amount: isInt`. What the caller sent never leaves the app.

## The version of your app

Vitthas compares requests before and after each deploy, so it has to know when the code is new. The SDK finds out by itself:

- On Coolify, Railway, Render and Heroku, and in an app that runs from a git checkout, the version is the commit
- Anywhere else it is an ID made from the files of your app, such as `build a1b2c3d`. It changes with your JavaScript, TypeScript, `package.json` or lockfile. A deploy that only changes something else, such as `.env`, does not count as a new version

This works in a container or with `NODE_ENV=production`, so what you change on your own machine is not a deploy. To name a version yourself, set `OTEL_RESOURCE_ATTRIBUTES=service.version=...` with every deploy.

## Databases it sees by itself

`Bun.sql`, `Bun.redis`, `pg`, `postgres` 4, `mysql2` 3.20, `ioredis` 5.11 and `redis` 5.12 or later, plus ORMs built on them such as Drizzle and TypeORM. Time in other databases shows up in the provider that calls them.

## Data it never collects

Bodies, headers, query strings, values in SQL and Redis keys never leave the app.
