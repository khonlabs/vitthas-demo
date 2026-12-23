# vitthas-demo

Demo หน้า Dashboard ของโครงงาน Developer-first Backend Observability Platform มีเฉพาะ frontend ข้อมูลทั้งหมดเป็นข้อมูลจำลอง

## เริ่มใช้งาน

ใช้ [Bun](https://bun.com) 1.5 ขึ้นไป

```sh
bun install
bun run dev      # http://localhost:3000
bun run typecheck
bun run build
```

## Deploy ด้วย Docker

```sh
docker build -t vitthas-demo .
docker run --rm -p 3000:3000 vitthas-demo   # http://localhost:3000
```

เปลี่ยนพอร์ตภายใน container ได้ด้วยตัวแปร `PORT` ค่าอื่นไม่ต้องตั้ง ถ้าจะรันโดยไม่ใช้ Docker ให้ใช้ `bun run build` แล้ว `bun run start`

## ลำดับที่แนะนำเวลาสาธิต

1. หน้า **ภาพรวม** บอกว่า 2 route แย่ลงหลัง deploy `orders-api v2.14.0`
2. กด **ดู trace ตัวอย่าง** ของ `GET /orders` จะเห็น query ซ้ำ (N+1) ใน `OrdersRepository.findWithItems`
3. สลับเป็น **ไม่มี adapter** เพื่อเทียบว่าถ้าไม่มีข้อมูลระดับเฟรมเวิร์กจะเห็นแค่ไหน
4. กด **เทียบก่อนและหลัง** เพื่อดูผลของ deploy แยกตามชั้น
5. เปิด `TypeError` เพื่อดูว่า fingerprint รวมข้อผิดพลาดอย่างไร
6. ลองสร้างกฎในหน้า **การแจ้งเตือน** และปรับ **Tail-based sampling** ในหน้า **การเชื่อมต่อ**

## โครงสร้าง

| ที่อยู่                      | หน้าที่                                                                  |
| ------------------------ | --------------------------------------------------------------------- |
| `src/schemas.ts`         | Zod schema ของข้อมูล ฟอร์ม และ search params                             |
| `src/mocks/`             | สร้าง trace จำลอง 14,000 รายการแบบ deterministic แล้วคำนวณทุกตัวเลขจากชุดนี้ |
| `src/lib/api.ts`         | จุดเดียวที่หน้าจออ่านข้อมูล เปลี่ยนเป็น `fetch()` ตรงนี้เมื่อมี Query API             |
| `src/lib/queries.ts`     | query options ของ TanStack Query                                      |
| `src/lib/fingerprint.ts` | ตัดค่าที่เปลี่ยนไปออกจากข้อความแล้วสร้าง fingerprint                           |
| `src/stores/ui.ts`       | สถานะ UI ใน Zustand (ธีม ช่วงเวลา บริการ มุมมอง trace)                    |
| `src/routes/`            | หน้าต่าง ๆ                                                              |

เวลาปัจจุบันของ demo ถูกตรึงไว้ที่ 24 ธ.ค. 2569 10:30 น. (`NOW` ใน `src/mocks/fixtures.ts`) สิ่งที่แก้ในหน้าจอ เช่น สถานะข้อผิดพลาดหรือกฎแจ้งเตือน จะกลับเป็นค่าเดิมเมื่อโหลดหน้าใหม่
