# จุดเชื่อมระหว่างส่วนงาน

แต่ละส่วนทำงานพร้อมกันได้เพราะคุยกันผ่านจุดเหล่านี้เท่านั้น จะเปลี่ยนจุดเชื่อมให้แก้ที่นี่และแจ้งส่วนที่ใช้อยู่

| จุดเชื่อม | ที่อยู่ | ฝั่งที่เขียน | ฝั่งที่อ่าน |
| --- | --- | --- | --- |
| attribute `fw.*` และชั้น | `packages/semantics` | SDK และ adapter | `ingest` |
| OTLP/HTTP พร้อม header `x-vitthas-key` | `apps/ingest/src/app.ts` | SDK, simulator, แอปใด ๆ | `ingest` |
| ไฟล์ติดตั้ง SDK ที่ `GET /sdk/<ไฟล์>` | `packages/semantics/src/sdk.ts` | `scripts/pack-sdk.ts` ตอน build `ingest` | หน้าเชื่อมต่อ, แอปของผู้ใช้ |
| `POST /v1/deploys` | `ReportDeployInputSchema` ใน `packages/contracts` | CI ของผู้ใช้ | `ingest` |
| ตาราง telemetry | `packages/clickhouse/migrations` | `ingest` เท่านั้น | `web`, `worker` |
| ตาราง metadata | `packages/postgres/src/schema` | `web`, `worker` | ทุก process |
| `Decide` ของ sampling | `packages/core/src/sampling.ts` | `packages/core` | `ingest` |
| `Job` ของงานเบื้องหลัง | `apps/worker/src/job.ts` | `apps/worker/src/jobs` | scheduler |
| หลักฐานของปัญหา `EvidenceSchema` | `packages/contracts/src/issue.ts` | ตัวตรวจจับ | หน้าจอ, AI |
| API ของหน้าเว็บ | `packages/contracts` และ `apps/web/src/server` | `apps/web/src/server` | `apps/web/src/lib/api.ts` |

## endpoint ที่ยังไม่ได้ทำ

`apps/web/src/server/modules/planned.ts` ประกาศ endpoint ที่ตกลงรูปแบบแล้วทั้งหมด ตอบ 501 พร้อมข้อความ "ส่วนนี้กำลังพัฒนา" หน้าจอส่วนใหญ่เรียกใช้จริงแล้ว

วิธีทำต่อ

1. ย้าย route ออกจาก `planned.ts` ไปไว้ใน module ของตัวเอง แล้วเพิ่มใน `app.ts`
2. เขียน query ใน `apps/web/src/server/queries` คืนค่าตาม schema ใน `packages/contracts`
3. เพิ่มเทสต์ใน `app.integration.test.ts` หรือไฟล์ข้างกัน ใช้ `createTestDatabases()` จาก `packages/testing`
4. เปิดหน้าจอดูกับข้อมูลจาก `bun run seed` ส่วนที่เคยแสดงว่ากำลังพัฒนาจะใช้งานได้เอง

## กติกาของงานเบื้องหลัง

- งานต้องรันซ้ำได้โดยผลไม่ซ้ำ เพราะ worker อาจหยุดกลางคัน
- ไม่เก็บ cursor ตามเวลาของข้อมูล trace ที่มาช้าหรือส่งย้อนหลังจะถูกข้าม ให้อ่านช่วงล่าสุดซ้ำแล้วเขียนแบบ upsert
- worker มีตัวเดียว งานชื่อเดียวกันไม่รันซ้อนกัน
