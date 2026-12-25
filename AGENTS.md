# Vitthas

ระบบสังเกตการณ์ backend สำหรับทีมเล็ก รับ trace จาก OpenTelemetry แล้วบอกว่า backend พังเพราะอะไร เป็นโครงงานจบที่ต้องใช้งานได้จริง ติดตั้งเองด้วย Docker Compose

ความจำของโปรเจกต์อยู่ใน [docs/wiki](docs/wiki/index.md) **อ่าน `docs/wiki/index.md` ก่อนเริ่มงานทุกครั้ง** แล้วเปิดเฉพาะหน้าที่เกี่ยวกับงาน

## คำสั่ง

| คำสั่ง | ใช้ทำอะไร |
| --- | --- |
| `bun install` | ติดตั้ง dependency |
| `bun run dev` | เปิดฐานข้อมูล, migrate แล้วรัน web, ingest, worker แบบ watch |
| `bun run seed` | สร้างโปรเจกต์ตัวอย่าง 3 ระบบพร้อมข้อมูล 24 ชั่วโมง (เปิด `dev` และสร้างบัญชีแรกก่อน) |
| `bun run test` | เทสต์ที่ไม่ใช้ฐานข้อมูล |
| `bun run test:integration` | เทสต์กับ PostgreSQL และ ClickHouse จริง (รัน `bun run infra` ก่อน) |
| `bun run test:e2e` | ติดตั้งจากศูนย์ด้วย Docker แล้วทำตามหน้าจอในเบราว์เซอร์ |
| `bun run eval:fingerprint` | วัดความถูกต้องของการจัดกลุ่มข้อผิดพลาด รันทุกครั้งที่แก้ `fingerprint.ts`, `message.ts` หรือ `stack.ts` |
| `bun run eval:regressions` | วัดความถูกต้องของการเทียบก่อนและหลัง deploy รันทุกครั้งที่แก้ `compare.ts`, `compare-deploy.ts` หรือ `regressions.ts` |
| `bun run eval:explanations` | วัดว่าคำอธิบายจาก AI ไม่แต่งข้อมูล จากคำตอบที่บันทึกไว้ รันทุกครั้งที่แก้ `packages/ai` |
| `bun run check` และ `bun run typecheck` | lint, รูปแบบโค้ด และ type |
| `bun run docs:check` | ER Diagram ตรงกับ schema และลิงก์ใน wiki ไม่เสีย |
| `bun run db:generate` / `bun run ch:generate` | สร้าง migration ของ PostgreSQL / type ของ ClickHouse หลังแก้ schema |

## โครงสร้าง

- `apps/web` หน้าเว็บและ API (`src/server`), `apps/ingest` รับ OTLP, `apps/worker` งานเบื้องหลัง, `apps/migrate` เตรียมฐานข้อมูล
- `packages/semantics` ชื่อ attribute และชั้น, `contracts` Zod schema ของ API, `core` ตรรกะของ trace ที่ไม่แตะ I/O
- `packages/ai` ถามโมเดลภาษาจากหลักฐานแล้วตรวจว่าคำตอบไม่แต่งข้อมูล
- `packages/sdk` แกนกลางของ SDK ที่ติดตั้งในแอปของผู้ใช้, `sdk-elysia` และ `sdk-nestjs` คือ adapter
- `packages/postgres`, `clickhouse`, `runtime`, `simulator`, `testing`
- ทิศทางการ import และสิ่งที่ห้ามอยู่ในแต่ละ package ดู [สถาปัตยกรรม](docs/design/architecture.md)

## หลักการเขียนโค้ด

- TypeScript ที่อ่านแล้วเข้าใจทันที ใช้ความสามารถของ library ก่อนเขียนเอง ไม่สร้าง abstraction ที่มีผู้ใช้เดียว
- แก้ที่ต้นเหตุ ย้ายหรือเขียนโครงใหม่ได้ถ้าทำให้โครงสร้างถูกต้องกว่า ไม่ทำ workaround
- รูปแบบข้อมูลที่ข้ามขอบเขต process ประกาศเป็น Zod schema ใน `packages/contracts` ที่เดียว แล้ว infer type
- เวลาเป็นมิลลิวินาทีทุกที่ จุดเวลาใน API เป็น epoch ms
- หน้าจอรู้จักแค่ `Layer` ห้ามมีเงื่อนไขตามชื่อเฟรมเวิร์กใน UI
- ฐานข้อมูลเก็บเฉพาะ hash ของ API key และเข้ารหัสค่าลับด้วย `createSealer`
- comment และข้อความบนหน้าจอเป็นภาษาไทยธรรมดา ประโยคสั้น บอกเหตุผลที่โค้ดบอกเองไม่ได้ ไม่ใช้ขีดยาวหรือลูกศรแทนคำ
- เทสต์พิสูจน์พฤติกรรมที่ผู้ใช้หรือ module อื่นพึ่งพา ชื่อเทสต์คือประโยคที่บอกพฤติกรรมนั้น

## ดูแล wiki

Wiki เป็นหน้าที่ของ LLM ทุกตัวที่ทำงานใน repository นี้ มีสามชั้น

1. `docs/sources` ข้อมูลดิบ เช่น โจทย์และข้อกำหนดจากอาจารย์ เพิ่มได้ ห้ามแก้ของเดิม
2. `docs/wiki` ความรู้ที่สรุปแล้ว แก้ให้เป็นปัจจุบันเสมอ หนึ่งเรื่องอยู่หน้าเดียว หน้าอื่นลิงก์ไป
3. ไฟล์นี้ กติกาของทั้งสองชั้น

ก่อนจบงานทุกครั้ง

- แก้หน้า wiki ที่ข้อมูลเปลี่ยนไป รวมถึงสถานะใน [แผนงาน](docs/wiki/plan.md)
- การตัดสินใจที่ย้อนกลับยาก เพิ่ม ADR ใน `docs/wiki/decisions` เลขถัดไป ไม่แก้ ADR เดิม แต่เขียนตัวใหม่แล้วเปลี่ยนสถานะตัวเก่า
- library ทำงานไม่ตรงกับที่คาด จดใน [ข้อควรรู้ของ stack](docs/wiki/stack-notes.md)
- เพิ่มหนึ่งบรรทัดท้าย [log](docs/wiki/log.md) แล้วรัน `bun run docs:check`

ไม่จดสิ่งที่อ่านจากโค้ดได้ในไม่กี่วินาที และไม่เก็บประวัติในหน้าความรู้ ประวัติอยู่ใน log และ git
