# @vitthas/nestjs

Sends every step of a [NestJS](https://nestjs.com) 11 or 12 app to Vitthas: middleware, guards, interceptors, pipes, controllers, providers, scheduled jobs, database queries and outgoing requests. Works with Express and Fastify, on Bun and on Node.js 22.15 or later.

```ts
import { Module } from '@nestjs/common'
import { VitthasModule } from '@vitthas/nestjs'

@Module({
  imports: [VitthasModule.forRoot()],
})
export class AppModule {}
```

`forRoot()` reads the address and API key from the `.env` you copied from the Connect page, so there is nothing else to fill in. If `ConfigModule` loads your `.env`, put `ConfigModule` first.

Controllers and providers need no changes. `@Cron`, `@Interval`, `@MessagePattern` and BullMQ's `@Processor` get their own trace for every job.

## Databases it sees by itself

`Bun.sql`, `Bun.redis`, `pg`, `postgres` 4, `mysql2` 3.20, `ioredis` 5.11 and `redis` 5.12 or later, plus ORMs built on them such as Drizzle and TypeORM. Time in other databases shows up in the provider that calls them.

## Data it never collects

Bodies, headers, query strings, values in SQL and Redis keys never leave the app.
