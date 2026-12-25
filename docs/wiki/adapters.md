# Adapter ของเฟรมเวิร์ก

Adapter ทำให้ span มี attribute กลางสามตัว ที่เหลือใช้ OpenTelemetry semantic conventions ตามปกติ หน้าจอไม่รู้จักชื่อเฟรมเวิร์กใดเลย เพิ่มเฟรมเวิร์กใหม่จึงไม่ต้องแก้ UI

| attribute | ตัวอย่าง | ความหมาย |
| --- | --- | --- |
| `fw.name` | `nestjs` | รหัสเฟรมเวิร์ก ชื่อที่ไม่รู้จักแสดงตามที่ส่งมา |
| `fw.layer` | `guard` | ชั้นกลาง หนึ่งใน `LAYERS` ของ `packages/semantics` |
| `fw.native` | `beforeHandle` | ชื่อที่เฟรมเวิร์กนั้นใช้เรียกขั้นตอนนี้ |

ตารางเทียบชื่อของแต่ละเฟรมเวิร์กคือ `NATIVE` ใน `packages/semantics/src/frameworks.ts` แสดงในหน้าการเชื่อมต่อ

## สองระดับของการเชื่อมต่อ

1. **มี adapter** Elysia v1 และ NestJS 11 ถึง 12 ได้ครบทุกขั้นตอน รวมถึง guard, pipe, provider และเวลาของแต่ละ hook ขอบเขตนี้มาจาก [คำสั่งของเจ้าของโปรเจกต์](../sources/2026-12-25-adapter-scope.md)
2. **ไม่มี adapter** แอปที่ใช้ OpenTelemetry มาตรฐานได้ชั้นเท่าที่ instrumentation บอก `packages/core/src/infer-layer.ts` อ่าน `express.type`, `fastify.type`, `nestjs.type` และ `koa.type` เป็นต้น

## วิธีใช้

```ts
// @vitthas/elysia ใส่ก่อน route แรก
new Elysia().use(vitthas())

// @vitthas/nestjs ใส่ใน module หลัก
@Module({ imports: [VitthasModule.forRoot()] })
```

ไม่ต้องส่งค่าใด ๆ adapter อ่านตัวแปรมาตรฐานของ OpenTelemetry จาก `.env` ชุดเดียวกับที่หน้าเชื่อมต่อให้คัดลอก ค่าที่ใส่แทนได้อยู่ใน `packages/sdk/src/options.ts`

NestJS รู้จัก provider ทุกตัวเอง ส่วน Elysia ไม่มี class ของ service ผู้ใช้จึงครอบด้วย `traceService(OrderService)` งานเบื้องหลังนอก NestJS ใช้ `traceJob(name, run)`

## ข้างในทำงานอย่างไร

| ส่วน | หน้าที่ |
| --- | --- |
| `packages/sdk` | เริ่ม OpenTelemetry, สร้างขั้นตอน, บันทึกข้อผิดพลาด, เก็บเวลาฐานข้อมูลและ HTTP ขาออก, ลบข้อมูลส่วนตัว, ส่ง OTLP |
| `packages/sdk-elysia` | แปลงเหตุการณ์จาก `.trace()` ของ Elysia เป็นขั้นตอน |
| `packages/sdk-nestjs` | ครอบ guard, pipe และ interceptor ที่จุดเรียกกลางของ NestJS จึงใช้ได้ทั้ง Express และ Fastify |

ฐานข้อมูลที่เห็นโดยไม่ต้องตั้งค่า รวมถึง ORM ที่ใช้ตัวเหล่านี้ เช่น Drizzle และ TypeORM

| วิธีเก็บ | library และรุ่นต่ำสุด |
| --- | --- |
| library ประกาศเองผ่าน `diagnostics_channel` | `postgres` 4.0, `mysql2` 3.20, `ioredis` 5.11, `redis` 5.12 |
| instrumentation ของ OpenTelemetry | `pg` |
| ครอบ client ของ Bun | `Bun.sql`, `Bun.redis` |

`bun:sqlite` และ MongoDB ยังไม่เห็น เวลาไปอยู่ในชั้นที่เรียก Elysia ครอบ service ด้วย `traceService()` ได้

กติกาที่ตั้งใจและไม่เห็นจากโค้ดทันที

- ขั้นตอนเล็กที่จบใน 1 ms โดยไม่ล้มเหลวและไม่ได้เรียกอะไรต่อไม่ถูกส่ง มีแค่ provider, ตัวอ่าน body และ middleware ที่ไม่มีชื่อ
- ข้อผิดพลาดบันทึกต้นเหตุที่ลึกที่สุด แต่ต่อ stack จนถึงโค้ดของแอป คำตอบ 4xx ที่แอปตั้งใจไม่นับเป็นข้อผิดพลาด
- Express และ NestJS ไม่บอกว่า middleware ตัวไหนตรวจสิทธิ์ จึงดูจากชื่อ แก้ได้ด้วยตัวเลือก `layers`
- แอปที่ตั้ง OpenTelemetry ไว้เองแล้ว SDK เพิ่มแค่ขั้นตอนของเฟรมเวิร์ก และส่งไปที่เดิมของแอป

## ข้อกำหนด

- Bun เป็นหลัก และต้องรันบน Node.js ที่ยังได้รับการดูแลได้ (22.15 ขึ้นไปตาม OpenTelemetry) ส่วนที่ใช้ API ของ Bun ต้องข้ามเองเมื่อไม่มี Bun
- dependency มีแค่ OpenTelemetry กับ `packages/semantics` เพราะติดตั้งในแอปของผู้ใช้ `scripts/pack-sdk.ts` ไม่ผ่านถ้ามีตัวอื่นหลุดเข้าไป
- SDK ล้มเหลวหรือปลายทางไม่ตอบ ต้องไม่ทำให้แอปช้าลงหรือพัง
- ไม่เก็บ body, header, query string และค่าในคำสั่ง SQL `packages/sdk/src/processor.ts` ส่งเฉพาะ attribute ที่อยู่ในรายการ
- ส่งทุก trace ไม่สุ่มที่ SDK เพราะตัวรับเป็นผู้ตัดสิน ดู [ADR 0004](decisions/0004-count-every-request.md)
- มีเทสต์กับเฟรมเวิร์กจริงที่ตรวจชั้นและลำดับของ span ทั้งบน Bun และ Node.js

## เพิ่ม adapter ใหม่

1. สร้าง `packages/sdk-<framework>` ที่เรียก `start()` และสร้างขั้นตอนด้วย `startStep()` จาก `packages/sdk`
2. เขียนแอปจริงใน `tests/app.ts` แล้วเทียบ `outline` ที่ได้จาก `launchTracedApp()` ของ `packages/testing`
3. เพิ่มรหัสใน `ADAPTERS` ของ `packages/semantics/src/sdk.ts` TypeScript จะบอกว่าต้องเพิ่มโค้ดตัวอย่างใน `snippets.ts` ตรงไหน

วิธีที่ SDK ถึงมือผู้ใช้อยู่ใน [ADR 0014](decisions/0014-serve-sdk-from-ingest.md)
