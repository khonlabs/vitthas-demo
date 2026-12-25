# @vitthas/elysia

ส่งทุกขั้นตอนของแอป [Elysia](https://elysiajs.com) v1 ไปที่ Vitthas: hook, guard, schema, handler, service, คำสั่งฐานข้อมูล และคำขอขาออก ใช้ได้บน Bun และ Node.js 20 ขึ้นไป

```ts
import { vitthas } from '@vitthas/elysia'
import { Elysia } from 'elysia'

new Elysia()
  .use(vitthas()) // บรรทัดแรกก่อน route ทั้งหมด
  .get('/', () => 'สวัสดี')
  .listen(3000)
```

`vitthas()` อ่านที่อยู่และ API key จาก `.env` ที่คัดลอกจากหน้าเชื่อมต่อ ไม่ต้องใส่อะไรเพิ่ม

## เห็นชั้น service

```ts
import { traceService } from '@vitthas/elysia'

export const orders = traceService({ find, create }, 'orders') // object
traceService(OrderService) // class รวมถึง static method
```

## งานเบื้องหลัง

```ts
import { traceJob } from '@vitthas/elysia'

new Worker('receipts', traceJob('receipts', async (job) => { /* ... */ }))
```

โปรเซสที่ไม่มีเว็บเรียก `startVitthas()` ก่อนหนึ่งครั้ง

## ข้อมูลที่ไม่เก็บ

body, header, query string, ค่าใน SQL และ key ของ Redis ไม่ถูกส่งออกจากแอป
