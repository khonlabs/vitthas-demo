# 0009 Pin release candidate versions

Status: accepted (2026-12-25)

## Context

The project owner chose Elysia 2 and Drizzle 1, which are still release candidates. Their APIs can change between releases.

## Decision

- Release candidates, and packages tied to them, have an exact version without `^`. The ones used by several packages are in the `catalog` of the root `package.json`.
- Upgrade them in a pull request of their own, apart from other work. Read the changelog, then run the tests, the type check and `bun run test:e2e`.
- Behavior that differs from a library's docs goes in the [stack notes](../stack-notes.md).

## When this ends

When both have a stable release, switch to normal version ranges and close this ADR.
