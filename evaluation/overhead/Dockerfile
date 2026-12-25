# The app under test installs the SDK from the same files users get. run.ts prepares the build context.
FROM oven/bun:1.5.0-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY sdk ./sdk
RUN bun install --frozen-lockfile && bun add --no-save ./sdk/*.tgz
COPY tsconfig.json ./
COPY src ./src
# Node.js cannot run TypeScript decorators directly.
RUN bun build src/nestjs.ts --target node --format cjs --packages external --outfile dist/nestjs.cjs

FROM oven/bun:1.5.0-alpine AS bun
WORKDIR /app
COPY --from=build /app ./

FROM node:24-alpine AS node
WORKDIR /app
COPY --from=build /app ./
