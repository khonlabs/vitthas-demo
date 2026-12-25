# 0001 Use Bun workspaces only

Status: accepted (2026-12-25)

## Context

The original plan in the project instructions was pnpm workspaces, Turborepo and Vitest. The project owner later chose Bun 1.5 as the runtime.

## Decision

Bun does everything: installing dependencies, workspaces, running scripts across packages (`bun run --filter`), bundling the server apps and running tests (`bun test`). Internal packages export their TypeScript files directly, so there is no build step between packages.

## Consequences

- Developers only need Bun and Docker.
- Type checking the whole repository takes a few seconds and building every app takes less than ten, so there is no need for a cache like Turborepo's yet. Look at this again if CI takes more than 5 minutes.
- Bun keeps the dependencies of each package apart, so code can only import what its own `package.json` declares.
