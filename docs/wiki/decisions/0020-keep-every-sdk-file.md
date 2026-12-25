# 0020 Keep every published SDK file

Status: accepted (2026-12-26). Replaces the part of [ADR 0014](0014-serve-sdk-from-ingest.md) that only serves the current version

## Context

An app installs the SDK from a URL of its own receiver, and `bun.lock` or `package-lock.json` keeps the checksum of that file. Version 0.2.0 of Vitthas packed a different file under the same SDK version. Every app with the SDK then failed its next clean install with `Integrity check failed`, although nothing in the app had changed. Raising the version alone would have turned that into a 404, because the receiver served only the current one.

An update of Vitthas must not touch the apps it watches.

## Decision

- `packages/sdk/published` keeps the files of every published SDK version, exactly as they were served. `ingest` serves all of them next to the current one.
- Packing the SDK compares it with the published file of the same version, and fails when they differ. So a change without a new `SDK_VERSION` fails in development and in CI, not on the machine of a user.
- `bun run sdk:keep` adds the current version to that folder before a release. The release workflow stops when the version is missing, or when a file of an earlier release was changed or removed.
- The SDK has its own version, apart from the version of Vitthas, so a release without SDK changes adds nothing.

## Consequences

- An app can install the version it has locked after any update, and moves to a newer SDK only when its owner runs the install command again.
- Each SDK version adds about 65 KB to the repository and to the image.
- The files of 0.1.0 are the ones from release v0.1.0. An app that installed the SDK from v0.2.0 has another file under the same version, and has to run the install command once more.
- An SDK version that was kept but not released yet can't change either. The next change takes the next number, and skipping a number does no harm.
- This also ends once the SDK is on npm, which keeps every version by itself. The kept files stay for the apps that point to a receiver.

## Alternatives not chosen

- **Copying older files out of the previous image during the build** keeps them out of git, but a build would need the registry and could not be repeated offline.
- **Attaching the files to GitHub releases** makes every install depend on GitHub, and the receiver would still need the files for apps that point to it.
- **Leaving the checksum out** is not possible. Both package managers always check it.
