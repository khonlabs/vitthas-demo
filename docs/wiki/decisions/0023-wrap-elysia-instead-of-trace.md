# 0023 Wrap the functions of an Elysia app instead of using `.trace()`

Status: accepted (2026-12-26)

## Context

The Elysia adapter listened to `.trace()`, which Elysia offers for this. Elysia writes code for every route, and `.trace()` makes it write other code. Streams were copied and lost their type, an error in a stream could end the process, some errors became other errors, and apps with signed cookies ended at the first request. The adapter undid these one by one, and every new version of Elysia could bring another.

`.trace()` also hides things. It does not see streams, WebSocket messages, jobs and hooks after the answer, does not say which plugin or macro a hook came from, and sends no end event for some hooks.

## Decision

- `packages/sdk-elysia` puts each function that the app gives to Elysia inside one of ours, and does not use `.trace()`. Ours show the source of the original, because Elysia reads it to decide what code to write. So Elysia writes the same code as without the SDK.
- The time between two functions of the app belongs to Elysia itself. A step for it appears when it is slow, when it fails or when it checks a schema.
- All parts of Elysia that the adapter relies on are in `app.ts`. It reads them before it changes anything, so with an unknown version of Elysia the app works as before, without traces.
- Constant answers get no hook from us, because an extra hook changes how older versions of Elysia answer.

## Consequences

- 756 answers of one app and 3,000 random apps are the same with and without the SDK, on Elysia 1.4.34. So are 756 answers and 600 random apps on each of 1.4.0, 1.4.10 and 1.4.20.
- Together with spans that are only made when they are sent, the SDK adds 40% less CPU to a request on Bun and 65% less on Node.js than version 0.2.0.
- The adapter depends on functions of Elysia that are not documented: `add`, `applyMacro`, `compile`, `handleError` and `router`. When a new 1.x version changes one of them, the tests with the real framework fail, and apps lose traces but keep working.
- Elysia 2 needs an adapter of its own.

## Alternatives not chosen

- **Keeping `.trace()`** and undoing its effects. Nothing tells when the list of effects is complete.
- **Only wrapping `fetch`** changes nothing in the app, but shows one step per request.
