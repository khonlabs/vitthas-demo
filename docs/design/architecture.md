# สถาปัตยกรรม

ระบบเป็น modular monolith หนึ่ง repository หนึ่ง Docker image แยกรันเป็น 3 process ตามลักษณะงาน เหตุผลอยู่ใน [ADR 0002](../wiki/decisions/0002-one-image-three-processes.md)

## Deployment

```mermaid
flowchart LR
  Browser[Browser] -->|HTTP 3000| Web[web: TanStack Start + Elysia]
  App[User backend + adapter] -->|OTLP/HTTP 4318| Ingest[ingest: OTLP receiver + tail sampler]
  CI[CI/CD] -->|POST /v1/deploys| Ingest
  Migrate[migrate: one-shot] --> PG[(PostgreSQL)]
  Migrate --> CH[(ClickHouse)]
  Web --> PG
  Web --> CH
  Ingest -->|API key, policy| PG
  Ingest -->|requests, spans, exceptions| CH
  Worker[worker: detectors, alerts, AI] --> PG
  Worker --> CH
  Worker -->|sample project| Ingest
  Worker --> Out[Webhook / SMTP / AI provider]
```

| Process | หน้าที่ | ถ้าหยุดทำงาน |
| --- | --- | --- |
| `migrate` | สร้าง secret ครั้งแรก แล้ว migrate ทั้งสองฐานข้อมูล จบแล้วออก | process อื่นยังไม่เริ่ม |
| `web` | หน้าเว็บ, Query API, บัญชีผู้ใช้, องค์กรและสิทธิ์ | ยังรับ trace และแจ้งเตือนต่อได้ |
| `ingest` | รับ OTLP, ประกอบ trace, ตัดสิน sampling, เขียน ClickHouse | SDK ลองส่งใหม่เอง หน้าเว็บยังดูข้อมูลเดิมได้ |
| `worker` | ตรวจจับ deploy และปัญหา, ประเมินกฎแจ้งเตือน, เรียก AI, เติมข้อมูลตัวอย่าง, ลบ telemetry ของโปรเจกต์ที่ลบแล้ว | งานทุกอย่างรันซ้ำได้ เมื่อกลับมาจึงทำรอบใหม่ต่อได้ทันที คำขออธิบายที่ค้างอยู่ก็ทำต่อ |

ฐานข้อมูลไม่เปิดพอร์ตออกนอก Docker network ถ้าฐานข้อมูลหยุดชั่วคราว `ingest` ยังรับ trace ต่อได้ ดู [ADR 0012](../wiki/decisions/0012-hold-until-written.md)

## Package

ลูกศรคือทิศทางการ import ไม่แสดงเส้นที่ผ่าน package อื่นอยู่แล้ว package ชั้นล่างไม่รู้จักชั้นบน และ `core` ไม่ต่อฐานข้อมูลหรือเครือข่าย

```mermaid
flowchart TD
  web[apps/web] --> contracts[packages/contracts]
  web --> core[packages/core]
  web --> postgres[packages/postgres]
  web --> clickhouse[packages/clickhouse]
  web --> alerts[packages/alerts]
  web --> runtime[packages/runtime]
  web --> ai[packages/ai]
  ingest[apps/ingest] --> core
  ingest --> postgres
  ingest --> clickhouse
  ingest --> runtime
  worker[apps/worker] --> alerts
  alerts --> core
  alerts --> postgres
  alerts --> clickhouse
  worker --> runtime
  worker --> ai
  worker --> simulator
  migrate[apps/migrate] --> postgres
  migrate --> clickhouse
  migrate --> runtime
  clickhouse --> core
  ai --> core
  postgres --> contracts
  core --> contracts
  contracts --> semantics[packages/semantics]
  adapters[packages/sdk-elysia, sdk-nestjs] --> sdk[packages/sdk]
  sdk --> semantics
  scripts --> simulator[packages/simulator]
  simulator --> contracts
```

| Package | มีอะไร | ห้ามมีอะไร |
| --- | --- | --- |
| `semantics` | ชื่อ attribute `fw.*`, ชั้น (layer), รายชื่อเฟรมเวิร์ก | dependency ใด ๆ เพราะติดไปกับ SDK ในแอปของผู้ใช้ |
| `contracts` | Zod schema ของ API, หลักฐาน, คำอธิบาย, การตั้งค่า | โค้ดที่ทำงานกับฐานข้อมูล |
| `core` | ประกอบ trace, คำนวณ self time, fingerprint, สรุปคำขอ | I/O ทุกชนิด จึงทดสอบได้โดยไม่ต้องมีฐานข้อมูล |
| `ai` | แปลงหลักฐานเป็นข้อเท็จจริง, ถามโมเดล, ตรวจคำตอบ | ฐานข้อมูล และการส่งข้อมูลอื่นนอกจากหลักฐาน |
| `postgres` | Drizzle schema, migration, client | ตรรกะของหน้าจอ |
| `clickhouse` | SQL migration, type ที่ hypequery สร้าง, client, ตัวเขียน | ตรรกะของหน้าจอ |
| `alerts` | วัดค่าของกฎแจ้งเตือน, เรียบเรียงข้อความ, ส่ง webhook และอีเมล ใช้ทั้งตอนดูย้อนหลังและตอนแจ้งจริง | ตารางเวลาและการลองใหม่ ซึ่งเป็นของ `worker` |
| `runtime` | อ่าน env, secret, log, ปิด process อย่างนุ่มนวล | ตรรกะของโดเมน |
| `sdk` | แกนกลางของ SDK: สร้างขั้นตอน, บันทึกข้อผิดพลาด, ลบข้อมูลส่วนตัว, ส่ง OTLP | โค้ดเฉพาะเฟรมเวิร์ก และ dependency อื่นนอกจาก OpenTelemetry |
| `sdk-elysia`, `sdk-nestjs` | แปลงขั้นตอนของเฟรมเวิร์กเป็นชั้นกลาง | dependency อื่นนอกจากเฟรมเวิร์กนั้นและ `sdk` |
| `testing` | ฐานข้อมูลเปล่าต่อหนึ่งไฟล์เทสต์ และตัวเปิดแอปจริงที่ใช้ SDK | การใช้งานนอกเทสต์ |
| `simulator` | สร้าง trace จำลองแล้วส่งเป็น OTLP จริง | ทางลัดเขียนลงฐานข้อมูลโดยตรง |

## เส้นทางของ trace หนึ่งตัว

1. SDK ส่งชุด span ไปที่ `POST /v1/traces` พร้อม header `x-vitthas-key`
2. `ingest` หา project จาก hash ของ key (จำไว้ในหน่วยความจำ 30 วินาที) ชุดที่เพิ่งรับไปแล้วได้คำตอบเดิมโดยไม่ประมวลผลซ้ำ ถ้าข้อมูลค้างเต็มตอบ 503 ให้ส่งใหม่
3. แปลง protobuf หรือ JSON เป็น `Span` รูปแบบเดียว และเดา layer จาก semantic conventions เมื่อไม่มี `fw.layer`
4. `TraceBuffer` รวม span ตาม `trace_id` แล้วรอนานตามหลักฐานว่ายังขาดอะไร ดู [ADR 0011](../wiki/decisions/0011-wait-by-evidence.md)
5. คำนวณ self time แล้วสรุปเป็น **request หนึ่งแถวต่อ entry span หนึ่งตัว**
6. ตัดสิน sampling จาก trace ทั้งตัวตามนโยบายของโปรเจกต์
7. เขียน `requests` ทุกแถว เขียน `exceptions` ทุกแถว และเขียน `spans` เฉพาะ trace ที่ถูกเลือกเก็บ ถ้าไม่สำเร็จลองชุดเดิมซ้ำจนได้

ข้อ 7 ทำให้จำนวนคำขอ, p95 และอัตราล้มเหลวตรงกับความจริงเสมอไม่ว่าจะตั้ง sampling ไว้เท่าไร นี่คือจุดที่ต่างจากการสุ่มที่ SDK หรือที่ OpenTelemetry Collector ดูเหตุผลใน [ADR 0004](../wiki/decisions/0004-count-every-request.md)
