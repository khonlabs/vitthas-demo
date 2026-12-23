import { describe, expect, test } from 'bun:test'
import { fingerprintInput, hashParts, messageParts, normalizeMessage } from './fingerprint'

describe('normalizeMessage', () => {
  test.each([
    ['deadlock detected while updating order 15140', 'deadlock detected while updating order <num>'],
    ['550 mailbox unavailable: user7373@example.com', '<num> mailbox unavailable: <email>'],
    ['did not respond within 3000ms (charge ch_cujkqf)', 'did not respond within <num>ms (charge <id>)'],
    ['connect ECONNREFUSED 10.0.4.17:9200', 'connect ECONNREFUSED <ip>'],
    [
      "Cannot read properties of undefined (reading 'x')",
      "Cannot read properties of undefined (reading 'x')",
    ],
  ])('%s', (message, expected) => {
    expect(normalizeMessage(message)).toBe(expected)
  })
})

test('messageParts ต่อกันแล้วได้ข้อความเดิม', () => {
  const message = 'order 15140 failed for a@b.co at 10.0.0.1'
  expect(
    messageParts(message)
      .map((p) => p.text)
      .join(''),
  ).toBe(message)
})

test('fingerprint ไม่เปลี่ยนเมื่อต่างกันแค่ค่าและเลขบรรทัด', () => {
  const hash = (id: number, line: number) =>
    hashParts(fingerprintInput('E', `order ${id}`, [{ fn: 'save', file: 'a.ts', line, inApp: true }]))
  expect(hash(1, 10)).toBe(hash(2, 99))
})
