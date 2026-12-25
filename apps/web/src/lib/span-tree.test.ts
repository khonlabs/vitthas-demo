import { expect, test } from 'bun:test'
import { type Layer, REPEATED_QUERY_MIN, type Span } from '@vitthas/contracts'
import { allRows, closestRow, findBottleneck, findNPlusOne, toRows, withoutAdapter } from './span-tree'

const span = (id: string, parentId: string | null, layer: Layer, self = 1, sql?: string): Span => ({
  id,
  parentId,
  layer,
  self,
  service: 'api',
  framework: 'nestjs',
  name: id,
  native: '',
  start: 0,
  duration: self,
  failed: false,
  error: null,
  attributes: sql ? { 'db.query.text': sql } : {},
})

const repeated = [
  { ...span('root', null, 'request'), duration: 100 },
  span('repo', 'root', 'provider'),
  ...Array.from({ length: REPEATED_QUERY_MIN }, (_, i) => span(`q${i}`, 'repo', 'db', 2, 'SELECT 1')),
]

test('พบ N+1 จาก query เดียวกันที่ caller เดียวกันเรียกซ้ำ', () => {
  const found = findNPlusOne(repeated)
  expect(found?.caller.id).toBe('repo')
  expect(found?.total).toBe(REPEATED_QUERY_MIN * 2)
  expect(findNPlusOne(repeated.slice(0, -1))).toBeNull()
})

test('query ซ้ำถูกยุบเป็นแถวเดียวจนกว่าจะกาง', () => {
  expect(toRows(repeated, new Set()).map((r) => r.kind)).toEqual(['span', 'span', 'repeat'])
  expect(toRows(repeated, new Set(['repeat-q0']))).toHaveLength(3 + REPEATED_QUERY_MIN)
})

test('ไม่มี adapter: ลูกย้ายไปอยู่ใต้บรรพบุรุษที่ยังเห็น', () => {
  const plain = withoutAdapter(repeated)
  expect(plain.some((s) => s.layer === 'provider')).toBe(false)
  expect(plain.filter((s) => s.layer === 'db').every((s) => s.parentId === 'root')).toBe(true)
})

test('คอขวดต้องกินเวลาส่วนใหญ่ของคำขอ', () => {
  const root = { ...span('root', null, 'request'), duration: 100 }
  expect(findBottleneck([root, span('slow', 'root', 'external', 80)])?.id).toBe('slow')
  expect(findBottleneck([root, span('ok', 'root', 'external', 20)])).toBeNull()
})

test('แถวที่เลือกถูกพับ: ไปที่แถวแม่ที่ยังเห็น', () => {
  const all = allRows(repeated)
  const closest = (key: string, toggled: string[]) =>
    closestRow(key, all, toRows(repeated, new Set(toggled))).key
  expect(closest('q3', [])).toBe('repeat-q0')
  expect(closest('q3', ['repeat-q0'])).toBe('q3')
  expect(closest('q3', ['repo'])).toBe('repo')
  expect(closestRow('repo', all, allRows(withoutAdapter(repeated))).key).toBe('root')
})
