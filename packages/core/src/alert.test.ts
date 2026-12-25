import { expect, test } from 'bun:test'
import { type AlertPoint, alertValue, incidentsOf } from './alert'

const MIN = 60_000
const P95 = { metric: 'p95', threshold: 300 } as const

/** หนึ่งค่าต่อหนึ่งนาที */
const everyMinute = (...values: (number | null)[]): AlertPoint[] =>
  values.map((value, minute) => ({ ts: minute * MIN, value }))
const repeat = <T>(times: number, value: T): T[] => Array.from({ length: times }, () => value)

test('เหตุการณ์เริ่มเมื่อเกินเกณฑ์ และจบตรงเวลาที่ค่าเริ่มกลับมาปกติ', () => {
  const points = everyMinute(100, 300, 301, 500, 400, ...repeat(6, 200))
  expect(incidentsOf(points, P95)).toEqual([{ start: 2 * MIN, end: 5 * MIN, peak: 500 }])
})

test('ค่าที่แกว่งขึ้นลงรอบเกณฑ์นับเป็นเหตุการณ์เดียว', () => {
  const points = everyMinute(...repeat(5, [400, 200, 200, 200]).flat())
  expect(incidentsOf(points, P95)).toEqual([{ start: 0, end: null, peak: 400 }])
})

test('ช่วงที่ไม่มีข้อมูลไม่ทำให้เหตุการณ์จบ และไม่ทำให้เริ่ม', () => {
  expect(incidentsOf(everyMinute(...repeat(30, null)), P95)).toEqual([])
  expect(incidentsOf(everyMinute(400, ...repeat(30, null)), P95)).toMatchObject([{ end: null }])
  // ปกติก่อนและหลังช่วงที่ไม่รู้ จึงนับเวลาต่อเนื่องกัน
  expect(incidentsOf(everyMinute(400, 200, null, null, null, null, 200), P95)).toMatchObject([{ end: MIN }])
})

test('ข้อผิดพลาดใหม่แจ้งเมื่อครบจำนวน ส่วนค่าอื่นต้องเกินเกณฑ์', () => {
  const points = everyMinute(1)
  expect(incidentsOf(points, { metric: 'newError', threshold: 1 })).toHaveLength(1)
  expect(incidentsOf(points, { metric: 'errorRate', threshold: 1 })).toHaveLength(0)
})

test('ประเมินทีละรอบต่อจากเหตุการณ์ที่เปิดอยู่ ได้ผลเดียวกับประเมินรวดเดียว', () => {
  const values = [400, 200, 200, 350, 900, ...repeat(7, 100), 310, 100, null, ...repeat(8, 100), 700]
  const points = everyMinute(...values)
  const saved: ReturnType<typeof incidentsOf> = []
  for (let now = 1; now <= points.length; now++) {
    const last = saved.at(-1)
    const since = last ? (last.end ?? last.start) : -1
    const open = last?.end === null ? saved.pop() : undefined
    const seen = points.slice(0, now).filter(({ ts }) => ts > since)
    saved.push(...incidentsOf(seen, P95, open))
  }
  expect(saved).toEqual(incidentsOf(points, P95))
  expect(saved).toHaveLength(3)
})

test('คำขอน้อยเกินไปไม่สรุป ยกเว้นล้มเหลวหลายครั้งจนชัดเจน', () => {
  const quiet = { total: 6, failures: 1, p95: 900 }
  expect(alertValue('p95', quiet)).toBeNull()
  expect(alertValue('errorRate', quiet)).toBeNull()
  expect(alertValue('errorRate', { ...quiet, failures: 6 })).toBe(100)
  expect(alertValue('errorRate', { total: 200, failures: 1, p95: 900 })).toBe(0.5)
  expect(alertValue('errorRate', { total: 0, failures: 0, p95: 0 })).toBeNull()
})
