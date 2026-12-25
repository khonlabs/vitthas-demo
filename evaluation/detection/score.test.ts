import { expect, test } from 'bun:test'
import { type Reported, type Run, scoreRun } from './score'

const culprit = { service: 'orders', version: '1.6.0' }
const slowOrders: Reported = {
  kind: 'latency_regression',
  title: 'GET /orders slowed from 9 ms to 76 ms',
  service: 'orders',
  blames: culprit,
  reportedAt: 5,
}
const run = (reported: Reported[], overrides: Partial<Run> = {}): Run => ({
  incident: 'order-history-items',
  keptPercent: 100,
  expected: [{ kind: 'latency_regression', route: 'GET /orders', service: 'orders', blames: 'orders' }],
  incidentAt: 0,
  culprit,
  deploys: 3,
  minutes: 24,
  reported,
  ...overrides,
})

test('an issue on the right route that blames the broken version is found with the right blame', () => {
  const { found, wrong } = scoreRun(run([slowOrders]))
  expect(found[0]).toMatchObject({ reported: slowOrders, blameRight: true })
  expect(wrong).toEqual([])
})

test('blaming another version is still found, but with the wrong blame', () => {
  const reported = { ...slowOrders, blames: { ...culprit, version: '1.5.0' } }
  expect(scoreRun(run([reported])).found[0]).toMatchObject({ reported, blameRight: false })
})

test('a slowdown on another route is a wrong finding', () => {
  const reported = { ...slowOrders, title: 'GET /orders/:id slowed from 8 ms to 40 ms' }
  const { found, wrong } = scoreRun(run([reported]))
  expect(found[0]!.reported).toBeUndefined()
  expect(wrong).toEqual([reported])
})

test('a problem of an external service must not blame a deploy', () => {
  const expected = [{ kind: 'slow_dependency' as const, route: 'POST /orders', service: 'orders' as const }]
  const slow = {
    ...slowOrders,
    kind: 'slow_dependency' as const,
    title: 'POST /orders waits payments for 2.5 s',
  }
  const blameOf = (reported: Reported) =>
    scoreRun(run([reported], { expected, culprit: null })).found[0]!.blameRight
  expect(blameOf(slow)).toBe(false)
  expect(blameOf({ ...slow, blames: null })).toBe(true)
})

test('errors nobody planted are kept apart from wrong findings', () => {
  const planted: Reported = { ...slowOrders, kind: 'error', title: 'TypeError: undefined is not an object' }
  const restart: Reported = {
    ...slowOrders,
    kind: 'error',
    title: 'ECONNREFUSED: Unable to connect',
    blames: null,
  }
  const expected = [
    { kind: 'error' as const, route: 'POST /orders', service: 'orders' as const, errorType: 'TypeError' },
  ]
  const { found, wrong, otherErrors } = scoreRun(run([restart, planted], { expected }))
  expect(found[0]!.reported).toBe(planted)
  expect(wrong).toEqual([])
  expect(otherErrors).toEqual([restart])
})
