# ติดตั้งและดูแลระบบ

```sh
docker compose up -d
```

เปิด `http://localhost:3000` แล้วสร้างบัญชีเจ้าของทันที คนแรกที่เปิดได้เป็นเจ้าของ ดังนั้นอย่าเปิด port สู่อินเทอร์เน็ตก่อนทำขั้นนี้ ต้องใช้ Docker Engine 25 ขึ้นไป ตอนไม่มีโหลดทั้งระบบใช้หน่วยความจำราว 300 MB

## ค่าที่ปรับได้

ไม่ต้องตั้งก็ใช้ได้ ถ้าต้องการให้เขียนในไฟล์ `.env` ข้าง `docker-compose.yml`

| ตัวแปร | ค่าเริ่มต้น | ใช้เมื่อ |
| --- | --- | --- |
| `WEB_PORT` | `3000` | port ของหน้าเว็บชนกับโปรแกรมอื่น |
| `INGEST_PORT` | `4318` | port ของตัวรับ OTLP ชนกับ Collector ที่มีอยู่ |
| `PUBLIC_URL` | ไม่มี | อยู่หลัง HTTPS เช่น `https://vitthas.example.com` |
| `PUBLIC_INGEST_URL` | ที่อยู่เดียวกับหน้าเว็บที่ `INGEST_PORT` | ตัวรับ OTLP ใช้โดเมนของตัวเอง ค่านี้แสดงในหน้าเชื่อมต่อ |
| `INGEST_MEMORY_MB` | `256` | ข้อมูลที่ตัวรับถือไว้ได้ระหว่างรอ trace ให้ครบและรอฐานข้อมูล เพิ่มเพื่อทนฐานข้อมูลหยุดได้นานขึ้น |
| `RETENTION_DAYS` | `30` | จำนวนวันที่เก็บคำขอ span และข้อผิดพลาด |
| `METRIC_RETENTION_DAYS` | `90` | จำนวนวันที่เก็บสถิติรายนาที |
| `VITTHAS_SECRET` | สุ่มเก็บใน volume `data` | ต้องการจัดการ secret เอง ยาวอย่างน้อย 32 ตัวอักษร เปลี่ยนแล้วทุกคนต้องเข้าสู่ระบบใหม่ |

แก้แล้วรัน `docker compose up -d` อีกครั้ง

## HTTPS

วาง reverse proxy ไว้หน้า port 3000 และ 4318 คนละโดเมนหรือคนละ port ก็ได้ ส่ง header `Host` เดิมมาด้วย แล้วตั้ง `PUBLIC_URL` กับ `PUBLIC_INGEST_URL`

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
- `ingest` เตือนว่าเขียน ClickHouse ไม่ได้: ข้อมูลยังอยู่ในหน่วยความจำและจะเขียนเองเมื่อ ClickHouse กลับมา อย่า restart `ingest` ระหว่างนั้น
- `ingest` เตือนว่าข้อมูลค้างเต็ม: ClickHouse หยุดนานหรือเขียนไม่ทัน แอปจะได้ 503 แล้วลองส่งใหม่เอง ถ้าเกิดบ่อยตอนฐานข้อมูลปกติให้เพิ่ม `INGEST_MEMORY_MB`
- แอปส่งแล้วไม่เห็นข้อมูล: `ingest` ตอบ 401 คือ API key ผิดหรือถูกยกเลิก และถ้าแอปรันใน Docker ต้องใช้ `host.docker.internal` แทน `localhost`
