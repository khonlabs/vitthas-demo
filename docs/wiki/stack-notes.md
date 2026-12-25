# ข้อควรรู้ของ stack

พฤติกรรมที่ไม่ตรงกับที่คาดและเคยทำให้เสียเวลา เวอร์ชันที่ใช้ดูใน `package.json` เหตุผลที่ตรึงเวอร์ชันอยู่ใน [ADR 0009](decisions/0009-pin-release-candidates.md)

## Bun 1.5

- dependency แยกตาม package ไฟล์ที่ root จึง import dependency ของ package อื่นไม่ได้ สคริปต์อยู่ใน workspace `scripts` เพราะเหตุนี้
- `bun test --bail` ข้าม `afterAll` ทำให้ process และ container ที่เทสต์เปิดไว้ค้าง อย่าใช้กับ `tests/e2e`
- อ่าน `experimentalDecorators` จาก `tsconfig.json` ในโฟลเดอร์ที่รัน ไม่ใช่โฟลเดอร์ของไฟล์ แอป NestJS จึงต้องเปิดจากโฟลเดอร์ของตัวเอง
- method ของ `Bun.RedisClient.prototype` เปลี่ยนค่าได้แต่ `configurable` เป็น false ครอบด้วย `Object.defineProperty` ต้องคง attribute เดิม
- error ของ `Bun.sql` ไม่มี stack ต้องใช้ stack ของชั้นที่เรียก
- stack ของ Bun ไม่มีชื่อ class และตัดฟังก์ชันที่จบด้วย `return other()` ออก ข้อความก็ต่างจาก Node.js เช่น `undefined is not an object (evaluating 'a.b')`
- `Bun.Glob` ไม่รองรับ `/` ในวงเล็บปีกกา
- `fetch` ตัดการเชื่อมต่อที่ไม่มีข้อมูลไหล 5 นาที แม้ตั้ง `signal` ไว้นานกว่า ปิดด้วย `timeout: false` ซึ่ง type ไม่รู้จัก
- `Bun.serve` ตัดคำขอที่ยังไม่ตอบใน 10 วินาที `web` จึงตั้ง `idleTimeout: 60` เพราะการลองเชื่อมต่อ AI นานกว่านั้น

## Elysia 2 RC

- schema และ macro อยู่ก่อน handler: `.get('/path', { query }, handler)` เอกสารของรุ่น 1 สลับกัน
- `.onError(Error, ...)` ดักข้อผิดพลาดของ Elysia เองด้วย ต้องคืน `undefined` ให้ `HTTPError` และ `ElysiaError`
- handler ที่คืน `.then(genericFunction)` ทำให้ type ของ Eden หาย ใช้ `async` และ `await`
- Eden แปลงข้อความที่หน้าตาเหมือนวันที่เป็น `Date` เราจึงตั้ง `parseDate: false`
- handler ที่คืน `null` ได้คำตอบว่างเปล่า Eden อ่านเป็น `''` แม้ type บอกว่า `null` ให้คืนเป็น object เช่น `{ saved: null }`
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
- หน้าที่ query ตอบ error ตอน hydrate มีข้อความ "concurrent rendering" ใน console หน้ายังใช้ต่อได้
- Vite ต้องมี `optimizeDeps.exclude: ['bun']` ไม่เช่นนั้นตอน dev จะหา builtin ไม่เจอ
- loader ของ route แม่และลูกเริ่มพร้อมกัน การพาไปโปรเจกต์ที่ถูกต้องจึงอยู่ใน `beforeLoad` ของ `_app` ไม่อย่างนั้นหน้าลูกดึงข้อมูลโดยยังไม่รู้โปรเจกต์
- static handler ของ srvx ไม่ส่ง `Cache-Control` จึงมี `apps/web/src/main.ts` ของเราเอง

## Better Auth

- ใช้ relations v2 ของ Drizzle ได้ผ่าน adapter และให้ฐานข้อมูลสร้าง id ด้วย `generateId: false`
- ตรวจ origin เฉพาะ route ของตัวเอง และปิดการตรวจเมื่อ `NODE_ENV=test` ทั้ง API จึงใช้ `apps/web/src/server/origin.ts` แทน
- ห้ามตั้ง `allowedHosts: ['*']` เพราะเปิดทางให้ปลอม host
- เปลี่ยน secret แล้ว session เดิมใช้ไม่ได้ทั้งหมด ลิงก์เชิญของเราเซ็นด้วยตัวเดียวกันจึงใช้ไม่ได้ด้วย

## Drizzle v1 RC

- ใช้ `snakeCase.table` และ `defineRelations` เงื่อนไขเขียนเป็น object: `where: { projectId }`
- `getSQLType()` ของคอลัมน์ array คืนชนิดของสมาชิก ดูว่าเป็น array จาก `column.dimensions`
- `defaultNow()` ใช้นาฬิกาของฐานข้อมูล ถ้าจะเทียบกับเวลาของ process ให้ใส่ `new Date()` เองตอน insert ไม่เช่นนั้นแถวใหม่อาจดูเหมือนอยู่ในอนาคต
- `drizzle-kit generate` ถามว่าเปลี่ยนชื่อหรือสร้างใหม่ ถ้ารันโดยไม่มี terminal จะจบด้วย `missing_hints` ตอบได้ด้วย `--hints '<json>'` ตามที่ข้อความบอก
- เงื่อนไขที่ค่าเป็น `undefined` ทำให้ query ล้มเหลว ไม่ได้ข้ามไป ใส่ด้วย `...(value && { value })` หรือ `value ?? EmptyFilter`


## AI SDK 7

- `Output.object` ของผู้ให้บริการแบบ `openai-compatible` ส่ง schema ไปบังคับจริงเมื่อตั้ง `supportsStructuredOutputs: true` เท่านั้น ไม่ตั้งจะเป็นแค่คำขอใน prompt
- โมเดลที่ library ยังไม่รู้จักได้ `max_tokens` สั้น คำตอบจึงขาดกลางคัน ตั้ง `maxOutputTokens` เองใน `connectModel`
- คำเตือนพิมพ์ลง `console` ตรง ๆ ปิดด้วย `globalThis.AI_SDK_LOG_WARNINGS = false`

## ClickHouse และ hypequery

- hypequery พิมพ์ทุก query ออก log เป็นค่าเริ่มต้น เราปิดไว้ใน `packages/clickhouse`
- เขียนข้อมูลเป็นชุดไม่ได้ ตัวเขียนจึงใช้ `@clickhouse/client` ตรง ๆ
- เวลาใน query ต้องผ่าน `instant(ms)` ไม่เช่นนั้น type ไม่ตรงกับ `DateTime64`
- SQL ที่ซ้อนกันเขียนด้วย `compiled` และ `param` จาก `packages/clickhouse` ส่วน `rawQuery` ของ hypequery เลิกใช้แล้ว
- ClickHouse 26 เปิด `async_insert` เป็นค่าเริ่มต้น เรารวมชุดเองแล้วจึงปิดในคำสั่งเขียน
- ตารางที่ตั้ง `non_replicated_deduplication_window` ทิ้งชุดที่เนื้อหาเหมือนกันเมื่อไม่ได้ส่ง token `insert` ของเราจึงสร้าง token ให้ทุกครั้ง
- ข้อความที่ถูกตัดกลาง emoji กลายเป็น JSON ที่ ClickHouse ไม่รับทั้งชุด แก้ด้วย `input_format_json_throw_on_bad_escape_sequence: 0`
- `SimpleAggregateFunction(max, Tuple(...))` เทียบจากช่องแรกของ tuple ใส่เวลาไว้หน้าสุดก็ได้ทั้งแถวของครั้งล่าสุด แก้ชื่อช่องแล้วต้องแก้ใน view ด้วย
- คอลัมน์จาก CTE ใน hypequery ต้องเลือกด้วย `rawAs('cte.column', 'column')` ไม่เช่นนั้น type ไม่รู้จัก
- `in` กับรายการว่างใน hypequery ได้ผลว่าง ส่วน `notIn` ได้ทุกแถว จึงไม่ต้องดักเอง
- ข้อความ query อยู่ใน `attributes` ซึ่งอ่านช้า นับจากคอลัมน์เล็กก่อนแล้ว join เฉพาะแถวที่เข้าข่าย เร็วขึ้นมาก
- เขียนทีละ trace พร้อมกันหลายร้อยครั้งทำให้ ClickHouse ตัดการเชื่อมต่อ เทสต์จึงใช้ `storeTraces` เขียนเป็นชุด
- `intDiv` ปัดค่าติดลบเข้าหาศูนย์ ข้อมูลก่อนช่วงเวลาจึงไหลเข้าแท่งแรก ใช้ `slotOf` ใน `queries/window.ts`
- `quantileTDigestResample` คืน `null` ในช่วงที่ไม่มีข้อมูลเมื่ออ่านเป็น JSON ได้แนวโน้มทุก route ใน query เดียว
- The `configs` section of `docker-compose.yml` lowers the memory use of ClickHouse and turns off its system logs, to fit a small machine

## Browser

- `navigator.clipboard` มีเฉพาะ HTTPS และ `localhost` คนที่เปิดด้วย IP ของเครื่องจะไม่มี ปุ่มคัดลอกทุกปุ่มจึงใช้ `useCopy` ซึ่งมีทางสำรอง

## Docker

- image ของฐานข้อมูลเปิดตัวชั่วคราวระหว่างติดตั้งครั้งแรก healthcheck ต้องต่อผ่าน TCP หรือชื่อเครื่อง ไม่เช่นนั้น `migrate` เริ่มก่อนเวลา
- อย่าตั้ง `ulimits.nofile` เครื่องที่จำกัดค่าไว้ต่ำกว่าจะเปิด container ไม่ได้
- Compose does not recreate a container when only the `content` of a config changes. The ClickHouse config is therefore also a label of the service, because a changed label does recreate it
- With both `build` and `image`, Compose pulls the image before it thinks of building. `docker-compose.override.yml` sets `pull_policy: build`, so a clone always runs its own code

## OpenTelemetry ของ Node.js

- SDK รวม span แล้วส่งทุก 5 วินาที นับแยกกันในแต่ละบริการ trace เดียวกันจึงมาถึงห่างกันได้ถึง 5 วินาทีแม้จบพร้อมกัน
- OTLP exporter ลองใหม่เฉพาะ 429, 502, 503 และ 504 ถ้าได้ 500 จะทิ้งข้อมูลชุดนั้นทันที
- `@opentelemetry/auto-instrumentations-node/register` ดัก SIGTERM แล้วไม่ปิด process แอปทดสอบต้องปิดด้วย SIGKILL
- ใช้บน Bun ได้ด้วย `bun --preload @opentelemetry/auto-instrumentations-node/register` และเห็นชั้นของ Express ครบ
- instrumentation ของ `pg` บันทึก exception เป็นข้อความรวม ข้อความจริงของฐานข้อมูลอยู่ในสถานะของ span
- `Date.now()` ของ SDK 3 ละเอียดแค่ 1 ms ขั้นตอนสั้นจึงเรียงผิด เราตั้งเวลาเริ่มเองใน `packages/sdk/src/clock.ts`
- `recordException` ใส่ `error.code` เป็น `exception.type` ถ้ามี ข้อผิดพลาดของ PostgreSQL จึงได้ชนิดเป็น `23505` ไม่ใช่ `DatabaseError`
- ฟังก์ชันที่เขียน `return promise` โดยไม่มี `await` หายไปจาก stack ของ V8
- Express 5 เรียก callback ของ `listen` พร้อม error เมื่อ port ไม่ว่าง ไม่ได้ throw

## TypeScript 7 และ tsdown

- ไม่สร้าง `.d.ts` ให้ไฟล์ที่หาผ่าน `node_modules` แม้เป็น workspace เดียวกัน adapter จึงมี `paths` ใน `tsconfig.json`

## Nodemailer

- เปลี่ยนเป็น STARTTLS เองเมื่อเซิร์ฟเวอร์รองรับ และตรวจใบรับรองด้วย relay ภายในที่เซ็นใบรับรองเองจึงส่งไม่ได้แม้ไม่ได้ขอให้เข้ารหัส
- ใบรับรองผิดได้ `code` เป็น `ESOCKET` เหมือนต่อไม่ได้ สาเหตุจริงอยู่ใน `originalCode`

## Biome

- จัดตารางใน Markdown ใหม่ทั้งหมด จึงไม่ให้ตรวจไฟล์ `.md`
