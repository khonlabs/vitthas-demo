# การพัฒนาในเครื่อง

ต้องมี Bun 1.5 และ Docker

```sh
bun install
bun run dev     # http://localhost:3000 และตัวรับ OTLP ที่ port 4318
bun run seed    # อีกหน้าต่าง หลังสร้างบัญชีแรกแล้ว: โปรเจกต์ตัวอย่าง 3 ระบบในองค์กรแรก
```

`bun run seed --live` ส่งข้อมูลต่อเนื่อง ใช้ตอนทำหน้าจอที่ต้องเห็นข้อมูลไหลเข้า ข้อมูลจำลองมีปัญหาที่ตั้งใจใส่ไว้ เช่น N+1 หลัง deploy และข้อผิดพลาดใหม่ ดูได้ใน `packages/simulator/src/scenarios`

ฐานข้อมูลของ `bun run dev` ชื่อ `vitthas-dev` แยกจากระบบที่ติดตั้งด้วย `docker-compose.yml` ล้างแล้วเริ่มใหม่ได้ด้วย `docker compose -f compose.dev.yml down --volumes`

## เทสต์

| ชนิด | ที่อยู่ | ใช้เมื่อ |
| --- | --- | --- |
| หน่วย | `*.test.ts` ข้างโค้ด | ตรรกะที่ไม่แตะ I/O โดยเฉพาะ `packages/core` |
| เชื่อมต่อ | `*.integration.test.ts` | query, migration, API แต่ละไฟล์ได้ฐานข้อมูลของตัวเองจาก `createTestDatabases()` จึงรันพร้อมกันได้ |
| แอปจริงกับ SDK | `packages/sdk*/tests` | `launchTracedApp()` รันแอปเป็นโปรเซสแยกบน Bun หรือ Node.js แล้วคืนขั้นตอนที่ส่งมา |
| ทั้งระบบ | `tests/e2e` | เส้นทางติดตั้งครั้งแรก ใช้ Docker image จริงและเบราว์เซอร์จริง |

`bun run load-test` เปิดตัวรับจริงกับฐานข้อมูลชั่วคราว แล้วพิสูจน์ว่าตัวเลขไม่เปลี่ยนตาม sampling และหน่วยความจำมีเพดาน ผลล่าสุดอยู่ใน [Tail-based Sampling](sampling.md) รันใหม่เมื่อแก้ `apps/ingest`

ความถูกต้องของการจัดกลุ่มข้อผิดพลาดวัดด้วย `bun run eval:fingerprint` วิธีเพิ่มตัวอย่างอยู่ใน [การจัดกลุ่มข้อผิดพลาด](error-grouping.md) ส่วนการหา route ที่แย่ลงหลัง deploy วัดด้วย `bun run eval:regressions` ใช้เวลาราวสามนาทีและต้องเปิด `bun run infra` ไว้ และการไม่แต่งข้อมูลของคำอธิบายจาก AI วัดด้วย `bun run eval:explanations` วิธีถามโมเดลใหม่อยู่ใน [คำอธิบายจาก AI](explanations.md#วัดใหม่)

## แก้ schema

- PostgreSQL: แก้ `packages/postgres/src/schema` แล้ว `bun run db:generate` ถ้าถามว่าเปลี่ยนชื่อหรือสร้างใหม่แต่ไม่มีหน้าจอให้ตอบ ดู [ข้อควรรู้](stack-notes.md)
- ClickHouse: เพิ่มไฟล์ SQL ถัดไปใน `packages/clickhouse/migrations`, `bun run migrate` แล้ว `bun run ch:generate`
- แก้ [ER Diagram](../design/er-diagram.md) ให้ตรง แล้วรัน `bun run docs:check`
