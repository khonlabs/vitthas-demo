# Vitthas

บอกว่า backend พังเพราะอะไร รับ trace จาก OpenTelemetry แล้วแสดงว่าเวลาหายไปในขั้นตอนไหนของเฟรมเวิร์ก ข้อผิดพลาดไหนเกิดซ้ำ และ deploy ไหนทำให้แย่ลง ติดตั้งบนเครื่องของคุณเองได้ด้วยคำสั่งเดียว

> กำลังพัฒนา ส่วนที่ใช้ได้แล้วและส่วนที่เหลืออยู่ใน [แผนงาน](docs/wiki/plan.md)

## เริ่มใช้งาน

ต้องมี Docker

```sh
git clone https://github.com/khonlabs/vitthas-demo.git vitthas
cd vitthas
docker compose up -d
```

เปิด <http://localhost:3000> สร้างบัญชี ตั้งชื่อโปรเจกต์ แล้วทำตามหน้าจอ Elysia และ NestJS มี SDK ที่เห็นทุกขั้นตอนของเฟรมเวิร์ก แอปอื่นที่ใช้ OpenTelemetry อยู่แล้วแค่เปลี่ยนที่อยู่กับ API key

ไม่ต้องมีไฟล์ `.env` การเปลี่ยน port, HTTPS, อัปเดต และสำรองข้อมูล อยู่ใน [ติดตั้งและดูแลระบบ](docs/wiki/operations.md)

## พัฒนา

ต้องมี [Bun](https://bun.com) 1.5 และ Docker

```sh
bun install
bun run dev     # http://localhost:3000
bun run seed    # อีกหน้าต่าง หลังสร้างบัญชีแรกแล้ว: ใส่โปรเจกต์ตัวอย่าง 3 ระบบ
```

| อ่านต่อ | |
| --- | --- |
| [Wiki](docs/wiki/index.md) | ความรู้ทั้งหมดของโปรเจกต์ เริ่มที่นี่ |
| [เอกสารออกแบบ](docs/design/README.md) | UML, ER Diagram และสถาปัตยกรรม |
| [AGENTS.md](AGENTS.md) | คำสั่ง โครงสร้าง และหลักการเขียนโค้ด สำหรับคนและ LLM |
