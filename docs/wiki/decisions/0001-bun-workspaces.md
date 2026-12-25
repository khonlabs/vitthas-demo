# 0001 ใช้ Bun workspaces อย่างเดียว

สถานะ: ใช้อยู่ (2026-12-25)

## บริบท

แผนเดิมในคำสั่งของโปรเจกต์คือ pnpm workspaces, Turborepo และ Vitest ต่อมาเจ้าของโปรเจกต์กำหนดให้ใช้ Bun 1.5 เป็น runtime

## ตัดสินใจ

ใช้ Bun ทำทุกหน้าที่: ติดตั้ง dependency, workspace, รันสคริปต์ข้าม package (`bun run --filter`), bundle แอปฝั่ง server และรันเทสต์ (`bun test`) package ภายใน export ไฟล์ TypeScript ตรง ๆ จึงไม่มีขั้น build ระหว่าง package

## ผลที่ตามมา

- เครื่องของนักพัฒนาต้องมีแค่ Bun กับ Docker
- typecheck ทั้ง repository ใช้ไม่กี่วินาทีและ build ทุกแอปไม่ถึงสิบวินาที จึงยังไม่ต้องมี cache แบบ Turborepo ถ้า CI ช้าเกิน 5 นาทีค่อยพิจารณาใหม่
- Bun ติดตั้ง dependency แบบแยกราย package โค้ดจึง import ได้เฉพาะสิ่งที่ประกาศใน `package.json` ของตัวเอง
