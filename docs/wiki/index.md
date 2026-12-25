# Wiki ของ Vitthas

ความจำของโปรเจกต์สำหรับคนและ LLM อ่านหน้านี้ก่อน แล้วเปิดเฉพาะหน้าที่เกี่ยวกับงาน กติกาการดูแลอยู่ใน [AGENTS.md](../../AGENTS.md)

## เริ่มที่นี่

- [ภาพรวมผลิตภัณฑ์](overview.md) ทำอะไร ให้ใคร และแต่ละวัตถุประสงค์อยู่ตรงไหนของระบบ
- [แผนงาน](plan.md) อะไรเสร็จแล้ว อะไรเหลือ ใครรับส่วนไหน และอะไรต้องรออะไร
- [การพัฒนาในเครื่อง](development.md) เปิดระบบ ใส่ข้อมูลจำลอง เขียนเทสต์

## การออกแบบ

- [เอกสารออกแบบ UML และ ER](../design/README.md) ต้นฉบับของบทที่ 3 และภาพสำหรับเล่ม
- [จุดเชื่อมระหว่างส่วนงาน](contracts.md) สัญญาที่ทำให้หลายคนทำพร้อมกันได้
- [หน้าจอและข้อความ](ui.md) รูปแบบของหน้าจอ สถานะที่ต้องมี และวิธีเขียนภาษาไทย
- [การเริ่มใช้งานครั้งแรก](onboarding.md) ขั้นตอนที่ผู้ใช้ใหม่และคนที่ถูกเชิญเห็น ข้อมูลตัวอย่าง และกติกาที่ห้ามทำให้ยากขึ้น
- [Tail-based Sampling และตัวรับ](sampling.md) เกณฑ์เก็บ trace ความทนทานของตัวรับ และผล load test
- [การจัดกลุ่มข้อผิดพลาด](error-grouping.md) กติกาของ fingerprint, ความถูกต้องที่วัดได้ และการเปิดปัญหาใหม่
- [การตรวจจับปัญหา](detection.md) เทียบก่อนและหลัง deploy, เกณฑ์ของตัวตรวจจับแต่ละตัว และความถูกต้องที่วัดได้
- [การแจ้งเตือน](alerts.md) เกณฑ์ของกฎ, การดูย้อนหลัง, การส่งซ้ำเมื่อไม่สำเร็จ และรูปแบบ webhook
- [คำอธิบายจาก AI](explanations.md) สิ่งที่ส่งให้ AI, วิธีตรวจว่าไม่แต่งข้อมูล และความถูกต้องที่วัดได้
- [Adapter ของเฟรมเวิร์ก](adapters.md) attribute กลาง, SDK ของ Elysia และ NestJS และวิธีเพิ่มเฟรมเวิร์ก

## การใช้งานจริง

- [ติดตั้งและดูแลระบบ](operations.md) ตัวแปร, HTTPS, อัปเดต, สำรองข้อมูล
- [ข้อควรรู้ของ stack](stack-notes.md) พฤติกรรมของ library ที่เคยทำให้เสียเวลา

## การตัดสินใจ

- [0001 ใช้ Bun workspaces อย่างเดียว](decisions/0001-bun-workspaces.md)
- [0002 หนึ่ง image สาม process](decisions/0002-one-image-three-processes.md)
- [0003 รับ OTLP เอง ไม่บังคับใช้ Collector](decisions/0003-otlp-without-collector.md)
- [0004 นับทุกคำขอ เก็บ span เฉพาะที่เลือก](decisions/0004-count-every-request.md)
- [0005 รูปแบบตารางใน ClickHouse](decisions/0005-clickhouse-schema.md)
- [0006 Elysia อยู่ใน TanStack Start](decisions/0006-elysia-inside-start.md)
- [0007 คนแรกที่เปิดเป็นเจ้าของ](decisions/0007-first-run-owner.md)
- [0008 ยังไม่ใช้ object storage](decisions/0008-no-object-storage-yet.md)
- [0009 ตรึงเวอร์ชันของ release candidate](decisions/0009-pin-release-candidates.md)
- [0010 จัดกลุ่มข้อผิดพลาดจากจุดที่เกิด](decisions/0010-group-errors-by-place.md)
- [0011 รอ trace ตามหลักฐานว่ายังขาดอะไร](decisions/0011-wait-by-evidence.md)
- [0012 ถือข้อมูลไว้จนกว่าจะเขียนสำเร็จ](decisions/0012-hold-until-written.md)
- [0013 เทียบก่อนและหลัง deploy ด้วยช่วงความเชื่อมั่น](decisions/0013-compare-deploys-with-confidence.md)
- [0014 ตัวรับ trace แจก SDK เอง](decisions/0014-serve-sdk-from-ingest.md)
- [0015 ส่งการแจ้งเตือนอย่างน้อยหนึ่งครั้งด้วยรหัสคงที่](decisions/0015-deliver-alerts-at-least-once.md)
- [0016 องค์กรเป็นขอบเขตของการมองเห็น](decisions/0016-organizations-own-projects.md)
- [0017 ตรวจคำตอบของ AI กับหลักฐานด้วยโค้ด](decisions/0017-verify-ai-against-evidence.md)
- [0019 Publish one compose file that names its own version](decisions/0019-publish-one-compose-file.md)

## ประวัติและต้นฉบับ

- [log](log.md) สิ่งที่เกิดขึ้นเรียงตามเวลา
- [ข้อกำหนดของวิชาและเล่ม](course.md) อาจารย์ต้องการอะไร และใช้หลักฐานจากไหน
- [แหล่งข้อมูลดิบ](../sources/README.md) โจทย์ของโครงงานและคำสั่งต้นฉบับ
