# 0006 Elysia อยู่ใน TanStack Start

สถานะ: ใช้อยู่ (2026-12-25)

## บริบท

ต้องการ API ที่มีสัญญาชัดเจน ใช้จากภายนอกได้ และหน้าเว็บเรียกโดยไม่ต้องเขียน type ซ้ำ

## ตัดสินใจ

Elysia ติดอยู่ที่ route `/api/$` ของ TanStack Start หน้าเว็บเรียกผ่าน Eden ที่ `apps/web/src/lib/api.ts` จุดเดียว ตอน render บน server เรียกแอปในหน่วยความจำ ใน browser ยิง HTTP

query ใน ClickHouse เขียนด้วย hypequery ซึ่งได้ type จาก schema จริง ส่วนการเขียนใช้ client ทางการเพราะ hypequery ไม่มีการเขียนแบบ batch

## ผลที่ตามมา

- เว็บและ API อยู่ origin เดียวกัน ไม่ต้องตั้ง CORS และใช้ cookie ได้ตรง ๆ
- เอกสาร API สร้างจาก Zod schema เปิดดูได้ที่ `/api/openapi`
- ไม่ใช้ server function ของ TanStack Start เพื่อให้มีทางเข้าข้อมูลทางเดียว
