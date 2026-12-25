import { describe, expect, test } from 'bun:test'
import { inventedIn } from './grounding'

const FACTS = [
  'p95 ของ GET /orders ก่อน deploy 118 ms จาก 341 คำขอ หลัง deploy 2.14 s จาก 295 คำขอ เพิ่มขึ้น 2.02 s คิดเป็น 1714% หรือ 18.1 เท่าของเดิม',
  'deploy orders-api เวอร์ชัน v2.14.0 แทนเวอร์ชัน v2.13.4 ไฟล์ที่เปลี่ยน: src/orders/orders.repository.ts',
  'ตำแหน่งในโค้ดเรียงจากจุดที่พัง: PricingService.applyCoupon (src/pricing/pricing.service.ts:48)',
  'query: SELECT * FROM order_items WHERE order_id = ?',
].join('\n')

const invented = (text: string) => inventedIn(text, FACTS, { names: 'all' })

describe('ตัวเลข', () => {
  test.each([
    'p95 เพิ่มจาก 118 ms เป็น 2.14 s',
    'p95 เพิ่มจาก 118 เป็น 2,140 มิลลิวินาที',
    'ช้าลงราว 18 เท่า จาก 295 คำขอ',
    'ช้าลงเป็น 2.1 วินาที',
    'ช้าลงเป็น ๒.๑๔ วินาที',
    'พังที่บรรทัด 48 ของ `pricing.service.ts`',
    'รวมเป็น 1 query แทนที่จะเป็น N+1',
  ])('ผ่านเมื่อตรงกับหลักฐานหรือปัดเศษถูก: %s', (text) => {
    expect(invented(text)).toEqual([])
  })

  test.each([
    ['ช้าลงเป็น 3.5 s', '3.5 s'],
    ['ช้าลงเป็น 2.14 ms', '2.14 ms'],
    ['ช้าลง 118%', '118%'],
    ['เกิดขึ้น 118 ครั้ง', '118 ครั้ง'],
    ['ช้าลงเป็น 2.143 s', '2.143 s'],
    ['ใช้เวลา 100-200 ms', '100-200'],
    ['มีผู้ใช้ได้รับผลกระทบ 5,000 คน', '5,000'],
  ])('ไม่ผ่านเมื่อค่าหรือหน่วยไม่ตรง: %s', (text, wrong) => {
    expect(invented(text)).toEqual([wrong])
  })

  test('ปัดเศษจนความหมายเปลี่ยนไม่ผ่าน', () => {
    expect(inventedIn('ช้าลง 2 เท่า', 'ช้าลง 1.5 เท่า', { names: 'all' })).toEqual(['2 เท่า'])
  })

  test('บอกว่ามากกว่าเท่าไรได้ ถ้าไม่ต่ำหรือเกินค่าจริงไปมาก', () => {
    const wrongIn = (text: string) => inventedIn(text, 'ช้าลง 5.6 เท่า', { names: 'all' })
    expect(wrongIn('ช้าลงมากกว่า 5 เท่า')).toEqual([])
    expect(wrongIn('ช้าลงมากกว่า 3 เท่า')).toEqual(['กว่า 3 เท่า'])
    expect(wrongIn('ช้าลงเกิน 7 เท่า')).toEqual(['เกิน 7 เท่า'])
  })
})

describe('ชื่อในโค้ด', () => {
  test.each([
    'เริ่มช้าหลัง deploy `v2.14.0` ซึ่งแก้ `orders.repository.ts`',
    'พังใน `PricingService.applyCoupon()` ที่ src/pricing/pricing.service.ts:48',
    'ส่ง `select * from order_items where order_id = ?` ซ้ำ',
    'ฟังก์ชัน applyCoupon อ่านค่าที่ไม่มี',
  ])('ผ่านเมื่อมีในหลักฐาน: %s', (text) => {
    expect(invented(text)).toEqual([])
  })

  test.each([
    ['แก้ที่ src/orders/orders.controller.ts', 'src/orders/orders.controller.ts'],
    ['เริ่มหลัง deploy v2.1', 'v2.1'],
    ['ตาราง `customers` ไม่มี index', 'customers'],
    ['CouponService.find คืนค่าว่าง', 'CouponService.find'],
    ['ตาม E2 เริ่มหลัง deploy', 'E2'],
  ])('ไม่ผ่านเมื่อไม่มีในหลักฐาน: %s', (text, wrong) => {
    expect(invented(text)).toEqual([wrong])
  })

  test('คำแนะนำพูดถึงคำสั่งของภาษาได้ แต่ชี้ไฟล์ที่ไม่มีในหลักฐานไม่ได้', () => {
    const advice = (text: string) => inventedIn(text, FACTS, { names: 'places' })
    expect(advice('รวม query ด้วย `WHERE order_id = ANY($1)` แล้วใช้ `Promise.all`')).toEqual([])
    expect(advice('เปิด `src/orders/dataloader.ts` แล้วแก้')).toEqual(['src/orders/dataloader.ts'])
  })
})
