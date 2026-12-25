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

test('finds an N+1 when the same caller repeats the same query', () => {
  const found = findNPlusOne(repeated)
  expect(found?.caller.id).toBe('repo')
  expect(found?.total).toBe(REPEATED_QUERY_MIN * 2)
  expect(findNPlusOne(repeated.slice(0, -1))).toBeNull()
})

test('repeated queries fold into one row until unfolded', () => {
  expect(toRows(repeated, new Set()).map((r) => r.kind)).toEqual(['span', 'span', 'repeat'])
  expect(toRows(repeated, new Set(['repeat-q0']))).toHaveLength(3 + REPEATED_QUERY_MIN)
})

test('without an adapter, children move under the nearest visible ancestor', () => {
  const plain = withoutAdapter(repeated)
  expect(plain.some((s) => s.layer === 'provider')).toBe(false)
  expect(plain.filter((s) => s.layer === 'db').every((s) => s.parentId === 'root')).toBe(true)
})

test('a bottleneck has to take most of the request', () => {
  const root = { ...span('root', null, 'request'), duration: 100 }
  expect(findBottleneck([root, span('slow', 'root', 'external', 80)])?.id).toBe('slow')
  expect(findBottleneck([root, span('ok', 'root', 'external', 20)])).toBeNull()
})

test('work after the answer is no bottleneck, because nobody waited for it', () => {
  const root = { ...span('root', null, 'request'), duration: 100 }
  const stream = { ...span('stream', 'root', 'handler', 60_000), start: 98 }
  expect(findBottleneck([root, stream])).toBeNull()
})

test('when the selected row is folded away, its visible parent row is selected', () => {
  const all = allRows(repeated)
  const closest = (key: string, toggled: string[]) =>
    closestRow(key, all, toRows(repeated, new Set(toggled))).key
  expect(closest('q3', [])).toBe('repeat-q0')
  expect(closest('q3', ['repeat-q0'])).toBe('q3')
  expect(closest('q3', ['repo'])).toBe('repo')
  expect(closestRow('repo', all, allRows(withoutAdapter(repeated))).key).toBe('root')
})
