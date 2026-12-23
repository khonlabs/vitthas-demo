# syntax=docker/dockerfile:1

FROM node:24-alpine AS build
WORKDIR /app
RUN npm install --global pnpm@10.28.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
# pnpm ใช้ symlink จึงคัดลอกตัวจริงออกมา srvx ไม่มี dependency อื่น
RUN cp -rL node_modules/srvx /srvx

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /srvx ./srvx
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO /dev/null "http://127.0.0.1:$PORT/setup" || exit 1
CMD ["node", "srvx/bin/srvx.mjs", "serve", "--prod", "--dir", "dist/server", "--entry", "server.js", "--static", "../client"]
