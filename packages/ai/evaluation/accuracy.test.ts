import { expect, test } from 'bun:test'
import { recordings } from './corpus'
import { answeredIn, CHECKS, caughtBy, fabricate } from './score'

const recorded = recordings()
const vitthas = CHECKS['**Vitthas**']!

/** ต่ำกว่าผลที่วัดได้เล็กน้อย แก้ตัวตรวจแล้วแย่ลงจะรู้ทันที */
test.each([
  ['ตัวเลขผิดไปครึ่งเท่า', 0.95],
  ['หน่วยเวลาผิดจาก ms เป็น s', 0.95],
  ['เวอร์ชันที่ไม่ได้อยู่ในหลักฐาน', 1],
  ['ไฟล์ที่ไม่ได้อยู่ในหลักฐาน', 1],
  ['อ้างหลักฐานผิดชิ้น', 0.9],
  ['อ้างหลักฐานที่ไม่มีจริง', 1],
])('คำตอบจริงที่ถูกแก้ให้มี%s ถูกตัดออก', (kind, minimum) => {
  const cases = fabricate(recorded, kind)
  expect(cases.length).toBeGreaterThan(0)
  expect(caughtBy(vitthas, cases) / cases.length).toBeGreaterThanOrEqual(minimum)
})

test.each(recorded.map((recording) => [recording.model, recording] as const))(
  'ตัวตรวจไม่ตัดคำตอบส่วนใหญ่ของ %s ทิ้ง ผู้ใช้จึงยังได้คำอธิบาย',
  (_, recording) => {
    const answered = answeredIn(recording)
    const usable = answered.filter(({ review }) => review.supported)
    expect(usable.length / answered.length).toBeGreaterThan(0.8)
  },
)
