# ติดตั้งและดูแลระบบ

```sh
docker compose up -d
```

เปิด `http://localhost:3000` แล้วสร้างบัญชีทันที คนแรกที่เปิดได้เป็นผู้ดูแลระบบ ดังนั้นอย่าเปิด port สู่อินเทอร์เน็ตก่อนทำขั้นนี้ ต้องใช้ Docker Engine 25 ขึ้นไป ตอนไม่มีโหลดทั้งระบบใช้หน่วยความจำราว 300 MB

## ค่าที่ปรับได้

ไม่ต้องตั้งก็ใช้ได้ ถ้าต้องการให้เขียนในไฟล์ `.env` ข้าง `docker-compose.yml`

| ตัวแปร | ค่าเริ่มต้น | ใช้เมื่อ |
| --- | --- | --- |
| `WEB_PORT` | `3000` | port ของหน้าเว็บชนกับโปรแกรมอื่น |
| `INGEST_PORT` | `4318` | port ของตัวรับ OTLP ชนกับ Collector ที่มีอยู่ |
| `PUBLIC_URL` | ไม่มี | อยู่หลัง HTTPS หรืออยากให้ข้อความแจ้งเตือนมีลิงก์ เช่น `https://vitthas.example.com` |
| `PUBLIC_INGEST_URL` | ที่อยู่เดียวกับหน้าเว็บที่ `INGEST_PORT` | ตัวรับ OTLP ใช้โดเมนของตัวเอง ค่านี้แสดงในหน้าเชื่อมต่อ |
| `INGEST_MEMORY_MB` | `256` | ข้อมูลที่ตัวรับถือไว้ได้ระหว่างรอ trace ให้ครบและรอฐานข้อมูล เพิ่มเพื่อทนฐานข้อมูลหยุดได้นานขึ้น |
| `RETENTION_DAYS` | `30` | จำนวนวันที่เก็บคำขอ span และข้อผิดพลาด |
| `METRIC_RETENTION_DAYS` | `90` | จำนวนวันที่เก็บสถิติรายนาที |
| `VITTHAS_SECRET` | สุ่มเก็บใน volume `data` | ต้องการจัดการ secret เอง ยาวอย่างน้อย 32 ตัวอักษร เปลี่ยนแล้วทุกคนต้องเข้าสู่ระบบใหม่ ต้องตั้งค่าอีเมลกับ AI ใหม่ และลิงก์เชิญที่ยังไม่ใช้ต้องคัดลอกใหม่ |

แก้แล้วรัน `docker compose up -d` อีกครั้ง

## HTTPS

วาง reverse proxy ไว้หน้า port 3000 และ 4318 คนละโดเมนหรือคนละ port ก็ได้ ส่ง header `Host` เดิมมาด้วย แล้วตั้ง `PUBLIC_URL` กับ `PUBLIC_INGEST_URL`

## องค์กรและสมาชิก

เจ้าขององค์กรเพิ่มอีเมลที่ **ตั้งค่า > สมาชิก** แล้วคัดลอกลิงก์ไปส่งเอง ลิงก์ขึ้นต้นด้วยที่อยู่ที่เปิดหน้านั้นอยู่ จึงต้องเปิดด้วย IP หรือโดเมนที่เพื่อนเข้าถึงได้ ไม่ใช่ `localhost`

ลืมรหัสผ่าน: ผู้ดูแลระบบสร้างลิงก์ตั้งใหม่ได้จากหน้าสมาชิก ถ้าผู้ดูแลระบบลืมเองให้รันบนเครื่องที่ติดตั้ง

```sh
docker compose exec web bun apps/web/dist/reset-password.js you@example.com
```

## การแจ้งเตือน

webhook ใช้ได้ทันที วาง URL ของ Slack, Discord หรือ Google Chat ในกฎได้เลย ข้อความจะมีลิงก์กลับมาที่ระบบเมื่อตั้ง `PUBLIC_URL` แล้ว

อีเมลต้องให้ผู้ดูแลระบบตั้งเซิร์ฟเวอร์ SMTP ที่หน้า **ตั้งค่า > อีเมล** ก่อน

- port 465 เข้ารหัสตั้งแต่เริ่มต่อ port อื่นเปลี่ยนเป็นเข้ารหัสหลังต่อแล้ว (STARTTLS) ใช้ 587 กับผู้ให้บริการส่วนใหญ่
- Gmail ต้องเปิดการยืนยันสองขั้นแล้วสร้างรหัสผ่านสำหรับแอป
- ผู้ให้บริการ cloud หลายรายปิด port 25 ขาออก

webhook ที่เขียนรับเอง

```http
POST /hook
content-type: application/json
webhook-id: 01a2ae5b-ad4d-71a5-b06e-6f2da6919a08

{
  "text": "หน้าสินค้าช้า: p95 เกิน 300 ms\n...",
  "url": "https://vitthas.example.com/routes?project=shop&sort=p95",
  "event": "firing",
  "test": false,
  "project": { "slug": "shop", "name": "Shop" },
  "rule": { "name": "หน้าสินค้าช้า", "metric": "p95", "routeId": null, "route": null, "threshold": 300, "windowMinutes": 15 },
  "incident": { "start": 1798221480000, "end": null, "peak": 605 },
  "deploys": [{ "service": "orders-api", "version": "v2.14.0", "ts": 1798221000000 }],
  "errors": []
}
```

ตอบ 2xx ภายใน 15 วินาที ถ้าไม่ได้ระบบจะส่งซ้ำด้วย `webhook-id` เดิม จำรหัสที่ทำไปแล้วไว้เพื่อไม่ทำซ้ำ `event` เป็น `recovered` เมื่อกลับมาปกติ และ `test` เป็น `true` เมื่อมาจากปุ่มส่งทดสอบ

## อัปเดต

```sh
git pull
docker compose up -d --build
```

`migrate` ปรับฐานข้อมูลก่อนบริการอื่นเริ่มเสมอ

## สำรองข้อมูล

การตั้งค่าและบัญชีอยู่ใน PostgreSQL สำรองระหว่างเปิดใช้งานได้

```sh
docker compose exec -T postgres pg_dump -U vitthas vitthas > vitthas.sql
```

สำรอง volume `vitthas_data` ด้วยถ้าไม่ได้ตั้ง `VITTHAS_SECRET` เอง เพราะค่าลับในฐานข้อมูลเข้ารหัสด้วย secret นั้น telemetry อยู่ใน volume `vitthas_clickhouse`

## ตรวจเมื่อมีปัญหา

- `docker compose ps -a` ดูว่าบริการไหนไม่ปกติ `migrate` ต้องจบด้วย `Exited (0)`
- `docker compose logs web ingest worker` log เป็น JSON บรรทัดละเหตุการณ์
- การแจ้งเตือนไม่มา: หน้าการแจ้งเตือนบอกสาเหตุที่ส่งไม่ถึงใต้ปลายทางของกฎ ถ้าขึ้นว่ายังประเมินไม่ได้แปลว่าคำขอในช่วงนั้นน้อยเกินไป ปลายทางหรือเซิร์ฟเวอร์อีเมลที่อยู่บนเครื่องเดียวกันต้องใช้ `host.docker.internal` แทน `localhost`
- `ingest` เตือนว่าเขียน ClickHouse ไม่ได้: ข้อมูลยังอยู่ในหน่วยความจำและจะเขียนเองเมื่อ ClickHouse กลับมา อย่า restart `ingest` ระหว่างนั้น
- `ingest` เตือนว่าข้อมูลค้างเต็ม: ClickHouse หยุดนานหรือเขียนไม่ทัน แอปจะได้ 503 แล้วลองส่งใหม่เอง ถ้าเกิดบ่อยตอนฐานข้อมูลปกติให้เพิ่ม `INGEST_MEMORY_MB`
- แอปส่งแล้วไม่เห็นข้อมูล: `ingest` ตอบ 401 คือ API key ผิดหรือถูกยกเลิก และถ้าแอปรันใน Docker ต้องใช้ `host.docker.internal` แทน `localhost`
