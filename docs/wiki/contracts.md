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
| เกณฑ์เก็บ trace `decideSampling` | `packages/core/src/sampling.ts` | `packages/core` | `ingest`, ผลล่วงหน้าใน `apps/web/src/server/queries/sampling.ts` ต้องใช้เกณฑ์เดียวกัน |
| `Job` ของงานเบื้องหลัง | `apps/worker/src/job.ts` | `apps/worker/src/jobs` | scheduler |
| `saveIssues` บันทึกและเปิดปัญหาใหม่ | `apps/worker/src/issues.ts` | ตัวตรวจจับทุกตัว | ตาราง `issue` |
| `setIssueStatus` เปลี่ยนสถานะโดยคน | `apps/web/src/server/queries/issues.ts` | `/errors`, `/issues` | ตาราง `issue` |
| `compareDeploy` ผลของ deploy ต่อทุก route | `packages/clickhouse/src/compare-deploy.ts` | `packages/clickhouse` | `web`, `worker` |
| `Detector` ของตัวตรวจจับ | `apps/worker/src/detect/finding.ts` | `apps/worker/src/detect` | `detect-issues` |
| `listDeployments` | `packages/postgres/src/deployments.ts` | `packages/postgres` | `web`, `worker` |
| หลักฐานของปัญหา `EvidenceSchema` | `packages/contracts/src/issue.ts` | ตัวตรวจจับ | หน้าจอ, AI |
| `explain` ถาม AI แล้วตรวจคำตอบกับหลักฐาน | `packages/ai/src/explain.ts` | `packages/ai` | งาน `explain-issues` |
| คำขอและผลของคำอธิบาย `issue_explanation` | `packages/postgres/src/schema/issue.ts` | `web` สร้างคำขอ, `worker` เขียนผล | หน้าปัญหาและหน้าข้อผิดพลาด |
| การเชื่อมต่อ AI `AiSetting` | `packages/contracts/src/ai-setting.ts` | `/settings/ai` | `web`, `worker` |
| การตั้งค่าของทั้งระบบ `createSettings` | `packages/postgres/src/settings.ts` | หน้าตั้งค่า | `web`, `worker` |
| API ของหน้าเว็บ | `packages/contracts` และ `apps/web/src/server` | `apps/web/src/server` | `apps/web/src/lib/api.ts` |

## endpoint ที่ยังไม่ได้ทำ

`apps/web/src/server/modules/planned.ts` ประกาศ endpoint ที่ตกลงรูปแบบแล้วทั้งหมด ตอบ 501 พร้อมข้อความ "ส่วนนี้กำลังพัฒนา" หน้าจอส่วนใหญ่เรียกใช้จริงแล้ว

วิธีทำต่อ

1. ย้าย route ออกจาก `planned.ts` ไปไว้ใน module ของตัวเอง แล้วเพิ่มใน `app.ts`
2. เขียน query ใน `apps/web/src/server/queries` คืนค่าตาม schema ใน `packages/contracts`
3. เพิ่มเทสต์ใน `app.integration.test.ts` หรือไฟล์ข้างกัน ใช้ `createTestDatabases()`, `requestSpan()` และ `storeTraces()` จาก `packages/testing` ถ้าต้องส่งผ่านตัวรับจริงใช้ `startIngest()` และใช้ `startAiServer()` แทนผู้ให้บริการ AI
4. เปิดหน้าจอดูกับข้อมูลจาก `bun run seed` ส่วนที่เคยแสดงว่ากำลังพัฒนาจะใช้งานได้เอง

## เพิ่มส่วนในหน้าตั้งค่า

1. ประกาศ `{ key, schema }` ใน `packages/contracts` เช่น `export const SmtpSetting = { key: 'smtp', schema: z.object({ ... }) }`
2. เขียน module ที่ `/api/settings/<ชื่อ>` ใช้ guard `{ owner: true }` อ่านและเขียนด้วย `context.settings` ซึ่งเข้ารหัสทั้งก้อนให้เอง `GET` ห้ามส่งค่าลับกลับ บอกแค่ว่าตั้งไว้แล้ว ช่องค่าลับที่เว้นว่างตอนบันทึกแปลว่าใช้ค่าเดิม
3. เพิ่มหนึ่งบรรทัดใน `apps/web/src/features/settings/sections.ts` ใส่ `ownerOnly: true` แล้วสร้าง `routes/_app/settings.<ชื่อ>.tsx` ที่ตั้ง `staticData: { worksWithoutData: true }`
4. worker อ่านค่าเดียวกันจาก `context.settings` ของ `JobContext` ได้ `null` เมื่อยังไม่ได้ตั้ง

## การเขียน telemetry

`clickhouse.insert(table, rows, { token })` token เดิมคือชุดเดิม ฐานข้อมูลรับครั้งเดียว ใช้เมื่อต้องลองใหม่ ไม่ส่ง token ก็ได้ ทุกครั้งจะถือเป็นชุดใหม่

## กติกาของงานเบื้องหลัง

- งานต้องรันซ้ำได้โดยผลไม่ซ้ำ เพราะ worker อาจหยุดกลางคัน
- ไม่เก็บ cursor ตามเวลาของข้อมูล trace ที่มาช้าหรือส่งย้อนหลังจะถูกข้าม ให้อ่านช่วงล่าสุดซ้ำแล้วเขียนแบบ upsert
- worker มีตัวเดียว งานชื่อเดียวกันไม่รันซ้อนกัน
- งานที่รอนานต้องส่ง `context.signal` ต่อให้สิ่งที่รอ ไม่เช่นนั้น `worker` ปิดไม่ทันเวลาที่ Docker ให้
- `saveIssues` หนึ่งครั้งห้ามมีโปรเจกต์และ fingerprint ซ้ำกัน PostgreSQL จะปฏิเสธทั้งชุด
