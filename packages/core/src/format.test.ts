import { expect, test } from 'bun:test'
import { clockIn } from './format'

const AT = Date.UTC(2026, 11, 31, 17, 5, 9)

test('a time is written for the time zone of the reader, also across midnight', () => {
  expect(clockIn('UTC').dateTime(AT)).toBe('31 Dec 17:05')
  expect(clockIn('Asia/Bangkok').dateTime(AT)).toBe('1 Jan 00:05')
  expect(clockIn('Asia/Kolkata').timeSec(AT)).toBe('22:35:09')
  expect(clockIn('America/New_York').day(AT)).toBe('31 Dec')
})

test('daylight saving time follows the date', () => {
  const berlin = clockIn('Europe/Berlin')
  expect(berlin.time(Date.UTC(2026, 6, 1, 12))).toBe('14:00')
  expect(berlin.time(Date.UTC(2026, 11, 1, 12))).toBe('13:00')
})
