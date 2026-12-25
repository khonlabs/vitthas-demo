# Sequence diagram

## ติดตั้งครั้งแรกจนเห็น trace แรก

```mermaid
sequenceDiagram
  actor User as ผู้ติดตั้ง
  participant Docker as Docker Compose
  participant Migrate as migrate
  participant Web as web
  participant DB as PostgreSQL
  participant Ingest as ingest
  participant App as แอปของผู้ใช้
  User->>Docker: docker compose up -d
  Docker->>Migrate: เริ่มเมื่อฐานข้อมูลพร้อม
  Migrate->>Migrate: สร้าง secret ถ้ายังไม่มี
  Migrate->>DB: สร้างตาราง
  Docker->>Web: เริ่มเมื่อ migrate สำเร็จ
  User->>Web: เปิด http://localhost:3000
  Web->>DB: มีบัญชีแล้วหรือยัง
  DB-->>Web: ยังไม่มี
  Web-->>User: หน้าเริ่มใช้งาน
  User->>Web: ชื่อ อีเมล รหัสผ่าน และชื่อองค์กร
  Web->>DB: สร้างบัญชีและองค์กรใน transaction เดียว
  Web-->>User: เข้าสู่ระบบแล้ว ให้ตั้งชื่อโปรเจกต์
  User->>Web: ชื่อโปรเจกต์และเฟรมเวิร์ก
  Web->>DB: สร้างโปรเจกต์และ API key
  Web-->>User: โค้ดที่มี key ใส่ไว้แล้ว และเริ่มรอ trace
  User->>App: วางโค้ดแล้วรัน
  App->>Ingest: POST /v1/traces
  Ingest-->>App: 200
  Web-->>User: ได้รับ trace แรกแล้ว เปิดดูได้เลย
```

## เชิญเพื่อนเข้าองค์กร

```mermaid
sequenceDiagram
  actor Owner as เจ้าขององค์กร
  actor Friend as เพื่อน
  participant Web as web
  participant DB as PostgreSQL
  Owner->>Web: เพิ่มอีเมลของเพื่อนและเลือกบทบาท
  Web->>DB: บันทึกคำเชิญ หนึ่งแถวต่ออีเมล
  Web->>Web: เซ็น id ของคำเชิญด้วย secret เป็นลิงก์
  Web-->>Owner: แถวของเพื่อนพร้อมปุ่มคัดลอกลิงก์
  Owner->>Friend: ส่งลิงก์ทางแชต
  Friend->>Web: เปิดลิงก์
  Web->>DB: ลายเซ็นถูกต้องแล้วจึงหาคำเชิญที่ยังไม่หมดอายุ
  alt อีเมลนี้ยังไม่มีบัญชี
    Friend->>Web: ชื่อและรหัสผ่าน
    Web->>DB: ลบคำเชิญ สร้างบัญชี และเข้าองค์กรใน transaction เดียว
  else มีบัญชีแล้ว
    Friend->>Web: เข้าสู่ระบบแล้วกดเข้าร่วม
    Web->>DB: ลบคำเชิญและเข้าองค์กรใน transaction เดียว
  end
  Web-->>Friend: ภาพรวมของโปรเจกต์ในองค์กร
```

ลบคำเชิญก่อนเข้าองค์กร กดพร้อมกันสองครั้งจึงสำเร็จครั้งเดียว บัญชีที่อีเมลไม่ตรงกับคำเชิญใช้ลิงก์ไม่ได้

## รับ trace และ tail-based sampling

```mermaid
sequenceDiagram
  participant SDK as SDK ในแอป
  participant API as OTLP receiver
  participant Keys as API key cache
  participant Buffer as TraceBuffer
  participant Core as Trace assembler
  participant Writer as BatchWriter
  participant CH as ClickHouse
  SDK->>API: POST /v1/traces
  API->>Keys: หา project จาก key
  Keys-->>API: project และ sampling policy
  alt ข้อมูลค้างเต็มหน่วยความจำที่กำหนด
    API-->>SDK: 503 ให้ส่งใหม่ใน 5 วินาที
  else รับได้
    API->>Buffer: เพิ่ม span
    API-->>SDK: 200
  end
  loop ทุก 500 ms
    Buffer->>Buffer: หา trace ที่ครบ หรือรอนานพอแล้ว
    Buffer->>Core: trace ทั้งตัว
    Core->>Core: self time, สรุปคำขอ, fingerprint
    Core->>Core: ตัดสิน sampling
    Core->>Writer: requests และ exceptions ทุกแถว
    Core->>Writer: spans เฉพาะ trace ที่เก็บ
  end
  loop จนกว่าจะเขียนสำเร็จ
    Writer->>CH: INSERT ทั้งชุดด้วย token เดิม
    CH-->>Writer: สำเร็จ หรือไม่ตอบ
  end
```

## จัดกลุ่มข้อผิดพลาดและเปิดใหม่เมื่อเกิดซ้ำ

```mermaid
sequenceDiagram
  participant Ingest as ingest
  participant CH as ClickHouse
  participant Worker as worker
  participant PG as PostgreSQL
  participant Web as web
  actor Dev as นักพัฒนา
  Ingest->>CH: exceptions พร้อม fingerprint
  CH->>CH: materialized view รวมเป็น error_groups
  loop ทุก 10 วินาที
    Worker->>CH: อ่านกลุ่มทั้งหมด
    Worker->>PG: อ่านปัญหาที่บันทึกไว้
    Worker->>PG: หา deploy ที่น่าสงสัยของกลุ่มที่มีเหตุการณ์ใหม่
    alt ยังไม่มีปัญหาของกลุ่มนี้
      Worker->>PG: สร้างปัญหาพร้อมหลักฐาน
    else แก้แล้วและเกิดหลังเวลาที่แก้
      Worker->>PG: เปิดใหม่พร้อม deploy ที่ทำให้กลับมา
    else ยังเปิดอยู่หรือเลิกติดตาม
      Worker->>PG: ปรับเวลาที่เกิดล่าสุด
    end
  end
  Dev->>Web: เปิดหน้าข้อผิดพลาด
  Web->>CH: กลุ่มและจำนวนครั้งใน 24 ชั่วโมง
  Web->>PG: สถานะและ deploy ที่น่าสงสัย
  Web-->>Dev: ข้อผิดพลาดที่ยังไม่แก้
  Dev->>Web: ทำเครื่องหมายว่าแก้แล้ว
  Web->>PG: สถานะ ผู้ปิดเรื่อง และเวลา
```

## เทียบก่อนและหลัง deploy แล้วเปิดปัญหา

```mermaid
sequenceDiagram
  participant Worker as worker
  participant CH as ClickHouse
  participant PG as PostgreSQL
  participant Web as web
  actor Dev as นักพัฒนา
  loop ทุก 1 นาที
    Worker->>PG: อ่าน deploy และปัญหาที่ยังตามดูอยู่
    loop แต่ละ deploy ใน 24 ชั่วโมง
      Worker->>CH: คำขอที่รันเวอร์ชันเดิมและเวอร์ชันใหม่ แยกตาม route
      CH-->>Worker: จำนวน สัดส่วนที่ล้มเหลว และการกระจายของเวลา
      alt คำขอน้อยเกินสรุป
        Worker->>CH: ขยายช่วงถึง deploy ข้างเคียงแล้วเทียบใหม่
      else มั่นใจว่าแย่ลง
        Worker->>CH: หาขั้นตอนหรือข้อผิดพลาดที่เพิ่มขึ้นจาก trace
      end
    end
    Worker->>CH: หา query ซ้ำและบริการภายนอกที่ช้า
    Worker->>PG: สร้าง ปรับ หรือเปิดปัญหาใหม่พร้อมหลักฐาน
  end
  Dev->>Web: เปิดหน้าปัญหา
  Web->>PG: ปัญหา หลักฐาน และ deploy ที่น่าสงสัย
  Web-->>Dev: ปัญหาที่ยังไม่แก้ จัดตาม deploy
  Dev->>Web: เปิด deploy ที่น่าสงสัย
  Web->>CH: เทียบก่อนและหลังด้วยเกณฑ์เดียวกับ worker
  Web-->>Dev: route ที่เปลี่ยนไปและชั้นที่เป็นต้นเหตุ
```

## อธิบายปัญหาด้วยหลักฐาน

```mermaid
sequenceDiagram
  actor Dev as นักพัฒนา
  participant Web as web
  participant PG as PostgreSQL
  participant Worker as worker
  participant AI as ผู้ให้บริการ AI
  Dev->>Web: เปิดปัญหาแล้วขอคำอธิบาย
  Web->>PG: สร้างคำขอสถานะ pending พร้อมสำเนาหลักฐาน
  Worker->>PG: รับงาน pending
  Worker->>AI: ส่งเฉพาะหลักฐานที่มีรหัส E1, E2 และตัดค่าส่วนตัวออกแล้ว
  AI-->>Worker: ข้อสรุปที่อ้างรหัสหลักฐาน
  Worker->>Worker: ตรวจตัวเลขและชื่อทุกตัวกับหลักฐานที่ข้อนั้นอ้าง
  opt ไม่เหลือข้อสรุปที่มีหลักฐานรองรับ
    Worker->>AI: บอกข้อที่ไม่ผ่านแล้วถามใหม่หนึ่งครั้ง
    AI-->>Worker: ข้อสรุปชุดใหม่
  end
  Worker->>PG: บันทึกเฉพาะข้อที่ผ่าน
  Web-->>Dev: คำอธิบายที่ทุกข้อกดดูหลักฐานได้
```

## แจ้งเตือน

```mermaid
sequenceDiagram
  participant Worker as worker
  participant CH as ClickHouse
  participant PG as PostgreSQL
  participant Out as Webhook หรือ SMTP
  loop ทุก 30 วินาที
    Worker->>PG: อ่านกฎที่เปิดอยู่และเหตุการณ์ล่าสุด
    Worker->>CH: ค่าของ metric ทุกนาทีที่ยังไม่ได้ตัดสิน
    alt เกินเกณฑ์และยังไม่มีเหตุการณ์เปิดอยู่
      Worker->>PG: เปิดเหตุการณ์และสร้างรายการส่งใน transaction เดียว
    else ต่ำกว่าเกณฑ์ต่อเนื่อง 5 นาที
      Worker->>PG: ปิดเหตุการณ์และสร้างรายการส่งใน transaction เดียว
    end
  end
  loop ทุก 5 วินาที
    Worker->>PG: จองรายการที่ถึงเวลาส่ง 30 วินาที
    Worker->>Out: ส่งข้อความพร้อมรหัสคงที่
    alt ส่งสำเร็จ
      Worker->>PG: บันทึกเวลาที่ส่ง
    else ส่งไม่สำเร็จ
      Worker->>PG: บันทึกสาเหตุ และนัดส่งใหม่โดยเว้นช่วงนานขึ้น
    end
    Note over Worker,PG: ถ้า worker หยุดก่อนบันทึกผล รายการพ้นเวลาจองแล้วถูกส่งใหม่ด้วยรหัสเดิม
  end
```
