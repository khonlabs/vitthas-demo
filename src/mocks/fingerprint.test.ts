import { expect, test } from 'bun:test'
import { fingerprintInput, hashParts } from './fingerprint'

test('fingerprint ไม่เปลี่ยนเมื่อต่างกันแค่ค่าและเลขบรรทัด', () => {
  const hash = (id: number, line: number) =>
    hashParts(fingerprintInput('E', `order ${id}`, [{ fn: 'save', file: 'a.ts', line, inApp: true }]))
  expect(hash(1, 10)).toBe(hash(2, 99))
})
