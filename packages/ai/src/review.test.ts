import { expect, test } from 'bun:test'
import type { Deploy, Evidence, Explanation } from '@vitthas/contracts'
import { factsOf } from './facts'
import { review } from './review'

const DEPLOY: Deploy = {
  id: '0190',
  service: 'orders-api',
  environment: 'default',
  version: 'v2.14.0',
  previousVersion: 'v2.13.4',
  ts: 0,
  source: 'reported',
  commit: 'e91c5d2',
  message: 'feat(orders): show items in order history',
  author: 'korn',
  filesChanged: ['src/orders/orders.repository.ts'],
}
const EVIDENCE: Evidence[] = [
  { id: 'E1', type: 'deployment', deploy: DEPLOY },
  {
    id: 'E2',
    type: 'metric',
    metric: 'p95',
    label: 'GET /orders',
    unit: 'ms',
    before: 118,
    after: 480,
    sampleSize: { before: 341, after: 295 },
  },
  {
    id: 'E3',
    type: 'repeated_query',
    traceId: 't1',
    statement: 'SELECT * FROM order_items WHERE order_id = ?',
    count: 23,
    totalMs: 310,
  },
]
const FACTS = factsOf({
  kind: 'latency_regression',
  title: 'GET /orders slowed from 118 ms to 480 ms',
  evidence: EVIDENCE,
})
const GOOD: Explanation = {
  summary: {
    text: 'After deploying `v2.14.0`, GET /orders runs the same query 23 times',
    evidence: ['E1', 'E3'],
  },
  claims: [
    { text: 'The p95 rose from 118 ms to 480 ms', evidence: ['E2'] },
    { text: 'The repeated query takes 310 ms in total', evidence: ['E3'] },
  ],
  nextSteps: [
    {
      text: 'Open `src/orders/orders.repository.ts` and combine them into one query',
      evidence: ['E1', 'E3'],
    },
  ],
  unknowns: ['The evidence does not say whether `order_items` has an index'],
}

test('an explanation that matches the evidence passes unchanged', () => {
  expect(review(GOOD, FACTS)).toEqual({ supported: GOOD, problems: [] })
})

test('a statement that cites evidence that does not exist is dropped and the others stay', () => {
  const claims = [...GOOD.claims, { text: 'The database is full', evidence: ['E9'] }]
  const { supported, problems } = review({ ...GOOD, claims }, FACTS)
  expect(supported?.claims).toEqual(GOOD.claims)
  expect(problems).toEqual([expect.stringContaining('E9')])
})

test('a number from evidence that is not cited fails, because the user must find it where the link goes', () => {
  const claims = [{ text: 'The query repeats 23 times', evidence: ['E2'] }, GOOD.claims[0]!]
  expect(review({ ...GOOD, claims }, FACTS).supported?.claims).toEqual([GOOD.claims[0]!])
})

test('an invented summary gives no explanation, even when the rest is right', () => {
  const summary = { text: 'Redis went down and made it 9.5 s slower', evidence: ['E2'] }
  expect(review({ ...GOOD, summary }, FACTS).supported).toBeNull()
})

test('user values in the error message and the name of who deployed are not sent to the AI', () => {
  const message = 'duplicate key: somchai@example.com already registered as 5512345'
  const { headline, evidence } = factsOf({
    kind: 'error',
    title: `DatabaseError: ${message}`,
    evidence: [
      {
        id: 'E1',
        type: 'exception',
        traceId: 't1',
        fingerprint: 'f1',
        exceptionType: 'DatabaseError',
        message,
        thrownIn: 'UsersService.create',
        count: 3,
        stack: [{ fn: 'UsersService.create', file: 'src/users.ts', line: 12, inApp: true }],
      },
      { id: 'E2', type: 'deployment', deploy: DEPLOY },
    ],
  })
  const sent = JSON.stringify({ headline, evidence })
  expect(sent).toContain('UsersService.create (src/users.ts:12)')
  for (const secret of ['somchai', '5512345', 'korn']) expect(sent).not.toContain(secret)
})
