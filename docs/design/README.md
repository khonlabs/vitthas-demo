# เอกสารออกแบบ

แผนภาพทั้งหมดเขียนด้วย Mermaid อยู่ในไฟล์ Markdown จึงดูบน GitHub ได้ทันทีและแก้ไปพร้อมกับโค้ด ใช้เป็นต้นฉบับของบทที่ 3 ในเล่ม

| เอกสาร | เนื้อหา |
| --- | --- |
| [กระบวนการและ use case](./process-and-use-cases.md) | Business process, use case, ผู้ใช้แต่ละบทบาท |
| [สถาปัตยกรรม](./architecture.md) | Deployment, component, เส้นทางของข้อมูล |
| [Class diagram](./classes.md) | โดเมนหลัก, adapter, pipeline, ตัวตรวจจับ |
| [Sequence diagram](./sequences.md) | ติดตั้งครั้งแรก, เชิญเพื่อนเข้าองค์กร, รับ trace, จัดกลุ่มข้อผิดพลาด, ตรวจจับและอธิบายปัญหา, แจ้งเตือน |
| [ER Diagram](./er-diagram.md) | ตารางใน PostgreSQL และ ClickHouse |

## นำเข้า StarUML

อาจารย์กำหนดให้ใช้ Astah หรือ StarUML ซึ่ง StarUML 7 สร้างแผนภาพจาก Mermaid ได้

1. เปิดเมนู **Tools > Generate Diagram by Mermaid**
2. วางโค้ดในบล็อก `mermaid` แล้วกด **Generate**
3. จัดตำแหน่งใหม่ตามต้องการ เพราะ StarUML วาง layout เอง

แผนภาพในโฟลเดอร์นี้ใช้เฉพาะ syntax ที่ StarUML รองรับ คือไม่มี subgraph, namespace, composite state และ style ยังไม่ได้ลองเปิดใน StarUML จริง ส่วน use case diagram ไม่มีใน Mermaid จึงเขียนเป็น flowchart แทน ถ้าต้องส่งเป็น use case แบบ UML ให้วาดใน StarUML ตามตารางในเอกสาร

## กันเอกสารกับโค้ดไม่ตรงกัน

`bun run docs:check` เทียบ ER Diagram กับ schema จริงใน `packages/postgres` และ `packages/clickhouse` ถ้าตารางหรือคอลัมน์ไม่ตรงกัน คำสั่งนี้และ CI จะไม่ผ่าน
