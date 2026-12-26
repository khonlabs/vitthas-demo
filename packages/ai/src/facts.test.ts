import { expect, test } from 'bun:test'
import type { Evidence } from '@vitthas/contracts'
import { factsOf } from './facts'

const exceptionWith = (message: string): Evidence => ({
  id: 'E1',
  type: 'exception',
  traceId: 'a'.repeat(32),
  fingerprint: 'f1',
  exceptionType: 'Error',
  message,
  thrownIn: 'OrdersService.create',
  count: 4,
  stack: [{ fn: 'OrdersService.create', file: 'src/orders.ts', line: 63, inApp: true }],
})
const sentFor = (message: string) =>
  JSON.stringify(factsOf({ kind: 'error', title: `Error: ${message}`, evidence: [exceptionWith(message)] }))

test.each([
  ['550 mailbox unavailable: somchai@example.com', 'somchai'],
  ['no reply from 10.0.3.15:6379', '10.0.3.15'],
  ['duplicate phone 0812345678', '0812345678'],
  ['card 4111 declined for "Somchai Jaidee"', 'Somchai'],
  ['user 7f3c1a52-9b1e-4c55-8f0e-2d6a1b3c4d5e not found', '7f3c1a52'],
])('user data in "%s" is not sent to the AI', (message, secret) => {
  expect(sentFor(message)).not.toContain(secret)
})

test.each([
  ['Bank gateway returned 503 for reference ref_5g45oz', '503'],
  ['could not serialize access (SQLSTATE 40001)', '40001'],
  ['Lock wait timeout exceeded: 1205', '1205'],
])('the error code in "%s" stays, because it points to the cause', (message, code) => {
  expect(sentFor(message)).toContain(code)
})

test('the AI sees where the code failed and how many times', () => {
  const sent = sentFor('boom')
  expect(sent).toContain('OrdersService.create (src/orders.ts:63)')
  expect(sent).toContain('4 times')
})

test('a deploy that is not a suspect is not mentioned next to the numbers', () => {
  const evidence: Evidence[] = [
    {
      id: 'E1',
      type: 'metric',
      metric: 'p95',
      label: 'POST /orders',
      unit: 'ms',
      before: 100,
      after: 400,
      sampleSize: { before: 90, after: 80 },
    },
  ]
  const [fact] = factsOf({ kind: 'latency_regression', title: 'POST /orders slowed', evidence }).evidence
  expect(fact!.fact).toContain('was 100 ms before it got worse')
  expect(fact!.fact).not.toContain('deploy')
})
