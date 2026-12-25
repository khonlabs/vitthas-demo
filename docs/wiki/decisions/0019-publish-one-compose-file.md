# 0019 Publish one compose file that names its own version

Status: accepted (2026-12-25)

## Context

Installing used to mean cloning the repository and building the image. The target team has no DevOps, so an installation should need Docker and nothing else, on Intel and on ARM, and an update should be as easy as the installation.

## Decision

- Every release has one file, `docker-compose.yml`, with the version of the image written in it. Installing is downloading that file and running `docker compose up -d`. Updating is doing the same thing again.
- The image is `ghcr.io/khonlabs/vitthas-demo`, one image for all processes as in [ADR 0002](0002-one-image-three-processes.md), for `linux/amd64` and `linux/arm64`. It is published on GitHub Container Registry only, where the workflow signs in with its own token and there is no second account to manage.
- The image has the same name as the repository. This one is a demo, and the product will get a repository of its own. Moving means replacing `khonlabs/vitthas-demo` in the files that `git grep` lists. The workflow needs no change.
- Pushing a tag such as `v0.1.0` is the only way to publish. `.github/workflows/release.yml` repeats every CI check, pushes the image, installs from the finished file without signing in, and only then creates the release.
- The ClickHouse settings are inline in `docker-compose.yml`. A second file would have to be downloaded and kept in step.
- `docker-compose.override.yml` exists only in the repository. Compose merges it by itself, so a clone builds its own source code with the same command.

## Consequences

- The file and the image always match. A new service, volume or variable reaches everyone who updates.
- Users must keep their settings in `.env`, because an update replaces `docker-compose.yml`.
- The volumes belong to the project name `vitthas`, not to a folder. Two installations on one machine need different values of `COMPOSE_PROJECT_NAME`.
- The databases are pinned to exact versions in the same file, so a release has been tested with the databases it starts. A new major version of PostgreSQL cannot open the data of the older one. The first release after 0.1.0 that moves to one must also bring an upgrade path.
- The build output is plain JavaScript. It is built once and copied into both images, without emulation. A dependency with native code would end this.
- PostgreSQL and ClickHouse still come from Docker Hub, which needs no account.

## Alternatives not chosen

- **A `latest` tag with `docker compose pull`** needs no new file, but the compose file grows old while the image moves on, and nobody can tell which version runs.
- **An install script** (`curl ... | sh`) hides what it does and does not work the same way on Windows.
- **Publishing the compose file as an OCI artifact** (`docker compose -f oci://...`) needs a recent Compose, and there is no file to read before running it.
