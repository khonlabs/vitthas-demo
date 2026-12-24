# vitthas-demo

Demo หน้า Dashboard ของโครงงาน Developer-first Backend Observability Platform มีเฉพาะ frontend ข้อมูลทั้งหมดเป็นข้อมูลจำลอง

## เริ่มใช้งาน

ใช้ [Bun](https://bun.com) 1.5 ขึ้นไป

```sh
bun install
bun run dev        # http://localhost:3000
bun run test       # ตรวจว่าข้อมูลจำลองถูกต้องและเล่าเรื่องตรงตามที่ตั้งใจ
bun run typecheck
bun run check      # Biome
bun run build
```

## Deploy ด้วย Docker

```sh
docker build -t vitthas-demo .
docker run --rm -p 3000:3000 vitthas-demo   # http://localhost:3000
```

เปลี่ยนพอร์ตภายใน container ได้ด้วยตัวแปร `PORT` ค่าอื่นไม่ต้องตั้ง ถ้าจะรันโดยไม่ใช้ Docker ให้ใช้ `bun run build` แล้ว `bun run start`

## โปรเจกต์จำลอง

สลับได้จากมุมบนซ้าย แต่ละโปรเจกต์มีปัญหาคนละแบบ และแสดงชื่อขั้นตอน stack trace และตัวเชื่อมฐานข้อมูลตามเฟรมเวิร์กจริง

| โปรเจกต์      | เฟรมเวิร์ก                                                       | ปัญหาที่ซ่อนอยู่                                                                                                      |
| ------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Talad Shop   | Express, Fastify, NestJS                                       | `GET /orders` query ซ้ำ (N+1) และ `POST /orders` ล้มเหลว หลัง deploy เดียวกัน                                        |
| Kapao Wallet | Hono, Elysia, Gin, Spring Boot                                 | `POST /v1/transfers` ช้าเพราะ Spring Boot เรียกบริการภายนอก เห็นได้ใน trace เดียวที่ผ่านทั้งสี่เฟรมเวิร์ก                      |
| Phak Booking | Laravel, Fiber, Elysia                                         | `GET /bookings` ช้าเพราะ middleware `RecordAuditTrail` ใหม่                                                       |
| Rian Dee     | Django REST Framework, Django Ninja, FastAPI, Starlette, Flask | `POST /quizzes/{quiz_id}/submit` ล้มเหลวเมื่อข้ามข้อ และ `GET /courses/{id}/` ช้าเพราะ `Depends()` โหลดโมเดลใหม่ทุกคำขอ |
| Song Wai     | Koa, ASP.NET Core, Echo, Chi, hapi                             | `POST /shipments` ช้าในขั้น model validation เพราะ regex ตรวจที่อยู่                                                   |
| Khao Den     | H3, AdonisJS, Litestar, BlackSheep                             | ตอนนี้ปกติ `GET /news/:slug` เคยช้าหลัง `v5.0.0` เพราะ cache key ใหม่ แล้วแก้ใน `v5.0.1`                                |

## ลำดับที่แนะนำเวลาสาธิต

1. หน้า **ภาพรวม** ของ Talad Shop บอกว่า route ไหนแย่ลงหลัง deploy ไหน
2. กด **ดู trace ตัวอย่าง** ของ `GET /orders` จะเห็น query ซ้ำ
3. สลับเป็น **ไม่มี adapter** เพื่อเทียบว่าถ้าไม่มีข้อมูลระดับเฟรมเวิร์กจะเห็นแค่ไหน
4. กด **เทียบก่อนและหลัง** เพื่อดูผลของ deploy แยกตามชั้น
5. สลับไป Kapao Wallet แล้วเปิด trace ของ `POST /v1/transfers` เพื่อดูคำขอเดียววิ่งผ่าน TypeScript, Go และ Java
6. เปิดหน้า **ข้อผิดพลาด** เพื่อดูว่า fingerprint รวมข้อผิดพลาดที่ข้อความต่างกันอย่างไร
7. ลองสร้างกฎในหน้า **การแจ้งเตือน** และปรับ **Tail-based sampling** ในหน้า **การเชื่อมต่อ**

กด `⌘K` หรือ `Ctrl K` เพื่อค้นหา route ข้อผิดพลาด หรือ trace ID ได้จากทุกหน้า

## โครงสร้าง

| ที่อยู่                | หน้าที่                                                         |
| ------------------ | ------------------------------------------------------------ |
| `src/routes/`      | URL, search params และการโหลดข้อมูลล่วงหน้า                      |
| `src/features/`    | หน้าจอแยกตามเรื่อง เช่น `trace`, `errors`, `alerts`              |
| `src/components/`  | ชิ้นส่วนที่ใช้ร่วมกันหลายหน้า `ui/` คือ shadcn/ui บน Base UI           |
| `src/lib/`         | ตรรกะที่ไม่ผูกกับหน้าจอ เช่น fingerprint, ลำดับ span และรูปแบบตัวเลข   |
| `src/lib/api.ts`   | จุดเดียวที่หน้าจออ่านข้อมูล เปลี่ยนเป็น `fetch()` ตรงนี้เมื่อมี Query API    |
| `src/schemas.ts`   | Zod schema ของข้อมูล ฟอร์ม และ search params                    |
| `src/stores/ui.ts` | สถานะ UI ใน Zustand เช่นธีมและมุมมอง trace                      |
| `src/mocks/`       | สร้าง trace จำลองแบบ deterministic แล้วคำนวณทุกตัวเลขจากชุดเดียวกัน |

ข้อมูลอยู่ใน TanStack Query ส่วนโปรเจกต์ ช่วงเวลา บริการ และตัวกรองอยู่ใน URL จึงส่งลิงก์ให้กันแล้วเห็นหน้าเดียวกัน

เพิ่มโปรเจกต์จำลองใหม่ได้โดยเขียนไฟล์ใน `src/mocks/projects/` แล้วใส่ใน `index.ts` ส่วนเฟรมเวิร์กใหม่เพิ่มที่ `src/lib/frameworks.ts`, `src/mocks/adapters.ts` และ `src/features/setup/snippets.ts`

เวลาปัจจุบันของ demo ถูกตรึงไว้ที่ 24 ธ.ค. 2569 10:30 น. (`src/lib/clock.ts`) สิ่งที่แก้ในหน้าจอ เช่น สถานะข้อผิดพลาดหรือกฎแจ้งเตือน จะกลับเป็นค่าเดิมเมื่อโหลดหน้าใหม่
