# syntax=docker/dockerfile:1

# image เดียวมีครบทุก process แต่ละบริการใน docker-compose.yml ต่างกันแค่คำสั่งที่รัน
FROM oven/bun:1.5.0-alpine AS build
WORKDIR /app
# ติดตั้งก่อนคัดลอกโค้ด แก้โค้ดแล้ว build ใหม่จะได้ไม่ต้องโหลด dependency ซ้ำ
COPY --parents package.json bun.lock apps/*/package.json packages/*/package.json scripts/package.json ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.5.0-alpine
WORKDIR /app
ENV NODE_ENV=production
# แต่ละแอปรวม dependency ไว้ใน dist แล้ว image จึงไม่ต้องมี node_modules
COPY --from=build --parents /app/./apps/*/dist /app/./packages/*/migrations ./
RUN mkdir /data && chown bun:bun /data
VOLUME /data
USER bun
EXPOSE 3000 4318
CMD ["bun", "apps/web/dist/main.js"]
