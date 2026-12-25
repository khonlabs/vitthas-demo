import { afterEach, expect, setSystemTime, test } from 'bun:test'
import { now } from './clock'

afterEach(() => {
  setSystemTime()
})

test('เวลาละเอียดกว่า 1 ms และไม่เดินถอยหลัง', () => {
  const times = Array.from({ length: 1_000 }, now)
  expect(times).toEqual(times.toSorted((a, b) => a - b))
  expect(new Set(times).size).toBeGreaterThan(100)
  expect(Math.abs(times.at(-1)! - Date.now())).toBeLessThan(5)
})

test('ตามนาฬิกาของเครื่องเมื่อถูกปรับ', () => {
  now()
  const hourAgo = Date.now() - 3_600_000
  setSystemTime(hourAgo)
  expect(Math.abs(now() - hourAgo)).toBeLessThan(5)
})
