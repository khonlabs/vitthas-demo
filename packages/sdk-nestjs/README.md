# @vitthas/nestjs

ส่งทุกขั้นตอนของแอป [NestJS](https://nestjs.com) 11 และ 12 ไปที่ Vitthas: middleware, guard, interceptor, pipe, controller, provider, งานตามเวลา คำสั่งฐานข้อมูล และคำขอขาออก ใช้ได้ทั้ง Express และ Fastify บน Bun และ Node.js 20 ขึ้นไป

```ts
import { Module } from '@nestjs/common'
import { VitthasModule } from '@vitthas/nestjs'

@Module({
  imports: [VitthasModule.forRoot()],
})
export class AppModule {}
```

`forRoot()` อ่านที่อยู่และ API key จาก `.env` ที่คัดลอกจากหน้าเชื่อมต่อ ไม่ต้องใส่อะไรเพิ่ม ถ้าใช้ `ConfigModule` อ่าน `.env` ให้ใส่ `ConfigModule` ไว้ก่อน

ไม่ต้องแก้ controller หรือ provider `@Cron`, `@Interval`, `@MessagePattern` และ `@Processor` ของ BullMQ ได้ trace ของตัวเองต่อหนึ่งงาน

## ข้อมูลที่ไม่เก็บ

body, header, query string, ค่าใน SQL และ key ของ Redis ไม่ถูกส่งออกจากแอป
