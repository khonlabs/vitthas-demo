# 0014 The trace receiver serves the SDK itself

Status: accepted (2026-12-25), except that only the current version is served, which [ADR 0020](0020-keep-every-sdk-file.md) replaces

## Context

Users have to install an adapter in their own app. The usual way is npm, but nobody owns the name `@vitthas` there yet, and the version on npm might not match the Vitthas a user has installed.

## Decision

- `packages/sdk` is a core that is never published. Each adapter bundles it, so users install one package. OpenTelemetry is a normal dependency, so the app and the adapter share the same one.
- `scripts/pack-sdk.ts` creates a `.tgz` exactly like the one that would go to npm (ESM, CommonJS and types) every time `ingest` is built.
- `ingest` serves it at `GET /sdk/vitthas-<adapter>-<version>.tgz` without an API key. The Connect page shows the command `bun add <receiver address>/sdk/...`.

## Consequences

- It can be installed right after `docker compose up -d`, and always matches the receiver.
- The app's `package.json` points to the receiver. A CI that can't reach that address can't install, for example when it was installed from `localhost`.
- The receiver only serves the current version. After `SDK_VERSION` goes up, apps that point to the old version have to change the number.
- The last two go away once the SDK is on npm. The files are ready. What is left is an account and the project owner's approval, then only the command in `snippets.ts` changes.
