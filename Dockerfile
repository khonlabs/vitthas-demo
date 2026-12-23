# syntax=docker/dockerfile:1

FROM oven/bun:1.5.0-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.5.0-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
# server ถูกรวมเป็นไฟล์เดียวตอน build จึงต้องการแค่ srvx ซึ่งไม่มี dependency อื่น
COPY --from=build /app/node_modules/srvx ./srvx
COPY --from=build /app/dist ./dist
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO /dev/null "http://127.0.0.1:$PORT/setup" || exit 1
CMD ["bun", "srvx/bin/srvx.mjs", "serve", "--prod", "--dir", "dist/server", "--entry", "server.js", "--static", "../client"]
