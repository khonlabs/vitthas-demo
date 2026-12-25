# syntax=docker/dockerfile:1

# One image holds every process. The services in docker-compose.yml differ only in the command they run.
# The build output is plain JavaScript, so one build on the native platform serves both Intel and ARM.
FROM --platform=$BUILDPLATFORM oven/bun:1.5.0-alpine AS build
WORKDIR /app
# Install before copying the source, so a code change does not download the dependencies again
COPY --parents package.json bun.lock apps/*/package.json packages/*/package.json scripts/package.json evaluation/package.json ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && mkdir /data

# No RUN in this stage: building it for another platform then needs no emulation
FROM oven/bun:1.5.0-alpine
WORKDIR /app
ENV NODE_ENV=production
# Each app bundles its dependencies into dist, so the image needs no node_modules
COPY --from=build --parents /app/./apps/*/dist /app/./packages/*/migrations ./
COPY --from=build --chown=bun:bun /data /data
COPY LICENSE ./
VOLUME /data
USER bun
EXPOSE 3000 4318
CMD ["bun", "apps/web/dist/main.js"]
