# 0006 Elysia runs inside TanStack Start

Status: accepted (2026-12-25)

## Context

We want an API with clear contracts that others can use too, and that the web app can call without writing types twice.

## Decision

Elysia is mounted at the `/api/$` route of TanStack Start. The web app calls it through Eden in one place, `apps/web/src/lib/api.ts`. While rendering on the server it calls the app in memory, and in the browser it uses HTTP.

ClickHouse queries use hypequery, which gets its types from the real schema. Writes use the official client, because hypequery can't insert in batches.

## Consequences

- The web app and API share an origin, so there is no CORS to set up and cookies just work.
- The API docs are generated from the Zod schemas, at `/api/openapi`.
- We don't use TanStack Start's server functions, so there is only one way in to the data.
