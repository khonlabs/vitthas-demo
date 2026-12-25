import { afterEach, expect, setSystemTime, test } from 'bun:test'
import { now } from './clock'

afterEach(() => {
  setSystemTime()
})

test('time is finer than 1 ms and never goes backwards', () => {
  const times = Array.from({ length: 1_000 }, now)
  expect(times).toEqual(times.toSorted((a, b) => a - b))
  expect(new Set(times).size).toBeGreaterThan(100)
  expect(Math.abs(times.at(-1)! - Date.now())).toBeLessThan(5)
})

test('follows the system clock when it is adjusted', () => {
  now()
  const hourAgo = Date.now() - 3_600_000
  setSystemTime(hourAgo)
  expect(Math.abs(now() - hourAgo)).toBeLessThan(5)
})
