# Adapter ของเฟรมเวิร์ก

Adapter ทำให้ span มี attribute กลางสามตัว ที่เหลือใช้ OpenTelemetry semantic conventions ตามปกติ หน้าจอไม่รู้จักชื่อเฟรมเวิร์กใดเลย เพิ่มเฟรมเวิร์กใหม่จึงไม่ต้องแก้ UI

| attribute | ตัวอย่าง | ความหมาย |
| --- | --- | --- |
| `fw.name` | `fastify` | รหัสเฟรมเวิร์ก ชื่อที่ไม่รู้จักแสดงตามที่ส่งมา |
| `fw.layer` | `guard` | ชั้นกลาง หนึ่งใน `LAYERS` ของ `packages/semantics` |
| `fw.native` | `preHandler hook` | ชื่อที่เฟรมเวิร์กนั้นใช้เรียกขั้นตอนนี้ |

ตารางเทียบชื่อของแต่ละเฟรมเวิร์กคือ `NATIVE` ใน `packages/semantics/src/frameworks.ts`

## สองระดับของการเชื่อมต่อ

1. **ไม่มี adapter** แอปที่ใช้ OpenTelemetry มาตรฐานได้ชั้นเท่าที่ instrumentation บอก `packages/core/src/infer-layer.ts` อ่าน `express.type`, `fastify.type`, `nestjs.type` และ `koa.type` เป็นต้น ใช้งานได้แล้ว
2. **มี adapter** ได้ครบทุกขั้นตอน รวมถึง guard, pipe, provider และเวลาของแต่ละ hook ยังไม่ได้ทำ

## API ที่ตั้งใจ

ผู้ใช้เพิ่มไม่กี่บรรทัดตามธรรมเนียมของเฟรมเวิร์กนั้น

```ts
// @vitthas/express
vitthas(app, { service: 'orders', endpoint: 'http://localhost:4318', apiKey: process.env.VITTHAS_API_KEY })

// @vitthas/fastify
await app.register(vitthas, { service: 'orders', endpoint: 'http://localhost:4318', apiKey: process.env.VITTHAS_API_KEY })

// @vitthas/nestjs
VitthasModule.forRoot({ service: 'orders', endpoint: 'http://localhost:4318', apiKey: process.env.VITTHAS_API_KEY })
```

## ข้อกำหนด

- รันบน Node.js ที่ยังได้รับการดูแลและบน Bun ได้ ไม่ใช้ API เฉพาะของ Bun
- dependency มีแค่ OpenTelemetry กับ `packages/semantics` เพราะติดตั้งในแอปของผู้ใช้
- SDK ล้มเหลวหรือปลายทางไม่ตอบ ต้องไม่ทำให้แอปช้าลงหรือพัง
- ไม่เก็บ body, header และค่าในคำสั่ง SQL
- ส่งทุก trace ไม่สุ่มที่ SDK เพราะตัวรับเป็นผู้ตัดสิน ดู [ADR 0004](decisions/0004-count-every-request.md)
- มีเทสต์กับเฟรมเวิร์กจริงที่ตรวจชั้นและลำดับของ span
- ทำเสร็จแล้วเพิ่มตัวเลือกเฟรมเวิร์กใน `apps/web/src/features/onboarding/snippets.ts` และตารางเทียบชื่อในหน้าการเชื่อมต่อ (ของเดิมในเดโมอยู่ที่ `git show a270035:src/features/setup/mapping.tsx`)
