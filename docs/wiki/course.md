# ข้อกำหนดของวิชาและเล่ม

ต้นฉบับอยู่ใน [โจทย์ของโครงงาน](../sources/2026-12-22-project-brief.md) หน้านี้บอกว่าข้อกำหนดแต่ละข้อใช้หลักฐานจากไหน

| ข้อกำหนด | หลักฐาน | สถานะ |
| --- | --- | --- |
| UML และ ER Diagram ก่อนลงโค้ด | [เอกสารออกแบบ](../design/README.md) | มีครบ ต้องนำเข้า StarUML หรือ Astah |
| Deep Tech ใช้จริงในระบบ | ตารางใน [ภาพรวม](overview.md) | ดู [แผนงาน](plan.md) |
| ห้ามใช้ NoSQL แทน RDB | PostgreSQL พร้อม foreign key เก็บ metadata ทั้งหมด ClickHouse เก็บเฉพาะ telemetry | ครบ |
| ติดตั้งด้วย Docker Compose คำสั่งเดียว | `docker-compose.yml` และ `tests/e2e/first-run.test.ts` | ครบ |
| Tail-based Sampling วัดผลได้ | ผล load test ใน [Tail-based Sampling](sampling.md) และ `bun run load-test` | ครบ |
| Error Fingerprinting วัดผลได้ | ตารางความถูกต้องเทียบ 6 วิธีใน [การจัดกลุ่มข้อผิดพลาด](error-grouping.md) และ `bun run eval:fingerprint` | ครบ |
| Trace-Deploy Correlation วัดผลได้ | ตารางเทียบกับวิธีตั้งเกณฑ์ใน [การตรวจจับปัญหา](detection.md) และ `bun run eval:regressions` | ครบบนระบบจำลอง |
| วัด overhead ของ SDK | ยังไม่มี | SDK พร้อมแล้ว รอส่วน H ใน [แผนงาน](plan.md) |
| วัดว่าหาสาเหตุได้เร็วกว่าใช้ log | ยังไม่มี | รอระบบครบ |

## สิ่งที่เล่มต้องแก้ตาม

stack เปลี่ยนจากที่เขียนไว้เดิม ถ้าบทที่ 1 หรือ 2 กล่าวถึงสิ่งเหล่านี้ต้องปรับ

- รันบน Bun แทน Node.js (SDK รันได้ทั้งสองแบบ) ใช้ Bun workspaces แทน pnpm และ Turborepo
- รับ OTLP เองและทำ tail-based sampling เอง OpenTelemetry Collector เป็นทางเลือก ดู [ADR 0003](decisions/0003-otlp-without-collector.md)
- วัตถุประสงค์ข้อ 2 เปลี่ยนจาก Express, Fastify และ NestJS เป็น ElysiaJS v1 และ NestJS ดู [คำสั่ง](../sources/2026-12-25-adapter-scope.md)
- กราฟเขียนเองแทน ECharts และใช้ `bun test` แทน Vitest

## กำหนดการ

- ปลายมกราคม 2570 Midway: เล่ม 3 บทแรก และ demo key functions
- กุมภาพันธ์ 2570: Query API, dashboard, แจ้งเตือน
- มีนาคม 2570: ทดสอบ ประเมินผล เล่มสมบูรณ์ และ Final Defense
