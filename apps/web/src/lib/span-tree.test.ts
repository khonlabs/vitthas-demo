import { describe, expect, test } from 'bun:test'
import { type Layer, REPEATED_QUERY_MIN, type Span } from '@vitthas/contracts'
import {
  allRows,
  closestRow,
  endOf,
  findBottleneck,
  findNPlusOne,
  queuedJobs,
  toRows,
  withoutAdapter,
} from './span-tree'

const span = (id: string, parentId: string | null, layer: Layer, self = 1, sql?: string): Span => ({
  id,
  parentId,
  layer,
  self,
  service: 'api',
  framework: 'nestjs',
  name: id,
  native: '',
  queued: false,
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
  expect(found).toMatchObject({ total: REPEATED_QUERY_MIN * 2, job: null })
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

describe('a job that a request put in a queue', () => {
  const sum = REPEATED_QUERY_MIN * 2
  const checkout = { ...span('checkout', null, 'request', 15), duration: 20 }
  const charge = { ...span('charge', 'checkout', 'job', 500 - sum), queued: true, start: 30, duration: 500 }
  const queries = repeated.slice(2).map((query) => ({ ...query, parentId: 'charge', start: 40 }))
  const spans = [checkout, charge, ...queries]

  test('makes the timeline longer than the request', () => expect(endOf(spans)).toBe(530))

  test('is not the bottleneck of a request that did not wait for it', () =>
    expect(findBottleneck(spans)?.id).toBe('checkout'))

  test('has its own repeated queries, which are not a share of the request', () =>
    expect(findNPlusOne(spans)).toMatchObject({ total: sum, job: { id: 'charge', duration: 500 } }))

  test('is known for every step inside it, also in the view without an adapter', () => {
    const jobOf = queuedJobs(spans)
    expect(withoutAdapter(spans).map((s) => jobOf(s.id)?.id)).toEqual([
      undefined,
      ...queries.map(() => 'charge'),
    ])
  })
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
