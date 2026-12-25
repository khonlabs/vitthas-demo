# โจทย์ของโครงงาน (22 ธ.ค. 2569)

คัดจากคำสั่งของโปรเจกต์

## โครงงาน

Developer-first Backend Observability Platform ("Know why your backend broke") ระบบสังเกตการณ์และตรวจสอบแบ็กเอนด์ที่มุ่งเน้นกลุ่มนักพัฒนาเป็นหลัก โครงงานจบวิทยาการคอมพิวเตอร์ มหาวิทยาลัยเกษตรศาสตร์ วิชา 01418499 กลุ่ม 4

กลุ่มเป้าหมายคือทีมเล็กที่ไม่มี DevOps เพราะเครื่องมือเดิม (Datadog, Sentry, Grafana Stack) หนัก แพง หรือใช้ยาก

## วัตถุประสงค์

1. รับ จัดเก็บ และแสดง trace จาก OpenTelemetry พร้อม metric ของ request และ error
2. ออกแบบ attribute กลางระดับ framework และทำ adapter สำหรับ Express, Fastify, NestJS
3. ทำหน้าจอสำหรับนักพัฒนา: ภาพรวม request, trace waterfall, การจัดกลุ่ม error, การแจ้งเตือน
4. วัด overhead ของ SDK และวัดว่าหา root cause ได้เร็วกว่าใช้ log อย่างเดียวหรือไม่

## ขอบเขต

- รับข้อมูลผ่าน OTLP ไม่ผูกภาษา แยกโปรเจกต์ด้วย API key
- Adapter เก็บ middleware, guard, pipe, handler, provider, job ใต้ attribute prefix `fw.`
- Dashboard ของ request/latency, waterfall ข้าม service, แจ้งเตือนผ่าน webhook และ email
- ตรวจจับปัญหาอัตโนมัติ (Automatic issue detection)
- AI อธิบายปัญหาโดยมีหลักฐานประกอบ (Evidence-based AI Explanation)
- ติดตั้งด้วย Docker Compose คำสั่งเดียว
- ฟีเจอร์เสริม 1-2 อย่าง
- ไม่ทำ: multi-tenancy, billing, SDK ภาษาอื่นนอกจาก TypeScript, clustering

## Deep Tech

เงื่อนไขของเกรด A ต้องใช้จริงในระบบ: Tail-based Sampling, Trace-Deploy Correlation, Error Fingerprinting

## จุดต่างจากคู่แข่ง

เทียบกับ Sentry, SigNoz, NestJS Observe, Grafana Stack จุดต่างหลักคือ adapter ที่ไม่ผูก framework และเพิ่ม framework ใหม่ได้โดยไม่ต้องแก้ UI

## ข้อกำหนดจากอาจารย์

- มีตารางเปรียบเทียบฟีเจอร์กับระบบที่มีอยู่จริง และ Deep Tech ที่ชัดเจน
- ทำ UML และ ER Diagram ก่อนลงโค้ด (Astah หรือ StarUML)
- ห้ามใช้ Firebase (NoSQL) มา implement RDB
- มี AWS Student Account งบ 50 USD สำหรับ PoC
- Midway ปลาย ม.ค. 2570: เล่ม 3 บทแรก และ UI mockup หรือ demo key functions

## แผนงาน

- ธ.ค. 2569: ค้นคว้า ออกแบบสถาปัตยกรรม เขียนบทที่ 1-2
- ม.ค. 2570: ระบบรับข้อมูลและ adapter, Midway
- ก.พ. 2570: Query API, Dashboard, แจ้งเตือน
- มี.ค. 2570: ทดสอบ ประเมินผล ทำเล่มสมบูรณ์ Final Defense
