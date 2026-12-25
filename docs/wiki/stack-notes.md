# ข้อควรรู้ของ stack

พฤติกรรมที่ไม่ตรงกับที่คาดและเคยทำให้เสียเวลา เวอร์ชันที่ใช้ดูใน `package.json` เหตุผลที่ตรึงเวอร์ชันอยู่ใน [ADR 0009](decisions/0009-pin-release-candidates.md)

## Bun 1.5

- dependency แยกตาม package ไฟล์ที่ root จึง import dependency ของ package อื่นไม่ได้ สคริปต์อยู่ใน workspace `scripts` เพราะเหตุนี้
- `bun test --bail` ข้าม `afterAll` ทำให้ process และ container ที่เทสต์เปิดไว้ค้าง อย่าใช้กับ `tests/e2e`
- อ่าน `experimentalDecorators` จาก `tsconfig.json` ในโฟลเดอร์ที่รัน ไม่ใช่โฟลเดอร์ของไฟล์ แอป NestJS จึงต้องเปิดจากโฟลเดอร์ของตัวเอง
- method ของ `Bun.RedisClient.prototype` เปลี่ยนค่าได้แต่ `configurable` เป็น false ครอบด้วย `Object.defineProperty` ต้องคง attribute เดิม
- error ของ `Bun.sql` ไม่มี stack ต้องใช้ stack ของชั้นที่เรียก
- `Bun.Glob` ไม่รองรับ `/` ในวงเล็บปีกกา

## Elysia 2 RC

- schema และ macro อยู่ก่อน handler: `.get('/path', { query }, handler)` เอกสารของรุ่น 1 สลับกัน
- `.onError(Error, ...)` ดักข้อผิดพลาดของ Elysia เองด้วย ต้องคืน `undefined` ให้ `HTTPError` และ `ElysiaError`
- handler ที่คืน `.then(genericFunction)` ทำให้ type ของ Eden หาย ใช้ `async` และ `await`
- Eden แปลงข้อความที่หน้าตาเหมือนวันที่เป็น `Date` เราจึงตั้ง `parseDate: false`
- route แบบ wildcard ไม่อยู่ใน type ของ treaty การเข้าและออกจากระบบจึงใช้ `fetch` ใน `lib/api.ts`

## Elysia 1 (เฉพาะ adapter)

- `.trace()` ไม่ส่งเหตุการณ์จบเมื่อ `resolve` หรือ `derive` คืน `status()` และส่ง `parse` สองครั้งเมื่อมี body
- มีเหตุการณ์ `handle` แม้ guard ตอบไปแล้ว ดูว่า handler ทำงานจริงได้จาก `'response' in context` ซึ่งมีเฉพาะเมื่อ route มี `onAfterHandle` อย่างน้อยหนึ่งตัว
- `mapDerive` และ `mapResolve` เปลี่ยน context เป็น object ใหม่ ส่วน `.trace()` ถือตัวเดิม
- error ใน `onRequest` ได้คำตอบ HTTP 200 เป็นพฤติกรรมของ Elysia เอง

## NestJS (เฉพาะ adapter)

- decorator เก็บข้อมูลไว้กับตัวฟังก์ชัน ครอบ method แล้วต้องคัดลอก metadata ไม่อย่างนั้น route หายไป
- middleware แบบฟังก์ชันถูกห่อเป็น class ที่ชื่อสุ่ม ต้องอ่านชื่อที่ `MiddlewareBuilder.apply`

## TanStack Start

- error จาก loader ที่ข้ามจาก server ไป browser เหลือแค่ `message` `src/start.ts` ลงทะเบียนตัวแปลงของ `ApiError` ไว้แล้ว
- หน้าที่ query ตอบ error ตอน hydrate มีข้อความ "concurrent rendering" ใน console เกิดเฉพาะส่วนที่ยังตอบ 501
- Vite ต้องมี `optimizeDeps.exclude: ['bun']` ไม่เช่นนั้นตอน dev จะหา builtin ไม่เจอ
- static handler ของ srvx ไม่ส่ง `Cache-Control` จึงมี `apps/web/src/main.ts` ของเราเอง

## Better Auth

- ใช้ relations v2 ของ Drizzle ได้ผ่าน adapter และให้ฐานข้อมูลสร้าง id ด้วย `generateId: false`
- ตรวจ origin เฉพาะ route ของตัวเอง และปิดการตรวจเมื่อ `NODE_ENV=test` ทั้ง API จึงใช้ `apps/web/src/server/origin.ts` แทน
- ห้ามตั้ง `allowedHosts: ['*']` เพราะเปิดทางให้ปลอม host

## Drizzle v1 RC

- ใช้ `snakeCase.table` และ `defineRelations` เงื่อนไขเขียนเป็น object: `where: { projectId }`
- `getSQLType()` ของคอลัมน์ array คืนชนิดของสมาชิก ดูว่าเป็น array จาก `column.dimensions`

## ClickHouse และ hypequery

- hypequery พิมพ์ทุก query ออก log เป็นค่าเริ่มต้น เราปิดไว้ใน `packages/clickhouse`
- เขียนข้อมูลเป็นชุดไม่ได้ ตัวเขียนจึงใช้ `@clickhouse/client` ตรง ๆ
- เวลาใน query ต้องผ่าน `instant(ms)` ไม่เช่นนั้น type ไม่ตรงกับ `DateTime64`
- `docker/clickhouse.yaml` ลดหน่วยความจำและปิด system log ให้พอดีกับเครื่องเล็ก

## Docker

- image ของฐานข้อมูลเปิดตัวชั่วคราวระหว่างติดตั้งครั้งแรก healthcheck ต้องต่อผ่าน TCP หรือชื่อเครื่อง ไม่เช่นนั้น `migrate` เริ่มก่อนเวลา
- อย่าตั้ง `ulimits.nofile` เครื่องที่จำกัดค่าไว้ต่ำกว่าจะเปิด container ไม่ได้

## OpenTelemetry ของ Node.js

- `@opentelemetry/auto-instrumentations-node/register` ดัก SIGTERM แล้วไม่ปิด process แอปทดสอบต้องปิดด้วย SIGKILL
- ใช้บน Bun ได้ด้วย `bun --preload @opentelemetry/auto-instrumentations-node/register` และเห็นชั้นของ Express ครบ
- instrumentation ของ `pg` บันทึก exception เป็นข้อความรวม ข้อความจริงของฐานข้อมูลอยู่ในสถานะของ span
- `Date.now()` ของ SDK 3 ละเอียดแค่ 1 ms ขั้นตอนสั้นจึงเรียงผิด เราตั้งเวลาเริ่มเองใน `packages/sdk/src/clock.ts`
- Express 5 เรียก callback ของ `listen` พร้อม error เมื่อ port ไม่ว่าง ไม่ได้ throw

## TypeScript 7 และ tsdown

- ไม่สร้าง `.d.ts` ให้ไฟล์ที่หาผ่าน `node_modules` แม้เป็น workspace เดียวกัน adapter จึงมี `paths` ใน `tsconfig.json`

## Biome

- จัดตารางใน Markdown ใหม่ทั้งหมด จึงไม่ให้ตรวจไฟล์ `.md`
