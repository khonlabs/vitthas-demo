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
  title: 'GET /orders ช้าลงจาก 118 ms เป็น 480 ms',
  evidence: EVIDENCE,
})
const GOOD: Explanation = {
  summary: { text: 'หลัง deploy `v2.14.0` คำขอ GET /orders ส่ง query เดิมซ้ำ 23 ครั้ง', evidence: ['E1', 'E3'] },
  claims: [
    { text: 'p95 เพิ่มจาก 118 ms เป็น 480 ms', evidence: ['E2'] },
    { text: 'query ที่ซ้ำใช้เวลารวม 310 ms', evidence: ['E3'] },
  ],
  nextSteps: [{ text: 'เปิด `src/orders/orders.repository.ts` แล้วรวมเป็น query เดียว', evidence: ['E1', 'E3'] }],
  unknowns: ['หลักฐานไม่บอกว่า `order_items` มี index หรือไม่'],
}

test('คำอธิบายที่ทุกข้อตรงกับหลักฐานผ่านครบโดยไม่ถูกแก้', () => {
  expect(review(GOOD, FACTS)).toEqual({ supported: GOOD, problems: [] })
})

test('ข้อที่อ้างหลักฐานไม่มีจริงถูกตัดออก ข้ออื่นยังอยู่', () => {
  const claims = [...GOOD.claims, { text: 'ฐานข้อมูลเต็ม', evidence: ['E9'] }]
  const { supported, problems } = review({ ...GOOD, claims }, FACTS)
  expect(supported?.claims).toEqual(GOOD.claims)
  expect(problems).toEqual([expect.stringContaining('E9')])
})

test('ตัวเลขจากหลักฐานข้ออื่นที่ไม่ได้อ้างไม่ผ่าน ผู้ใช้กดดูแล้วต้องเจอค่านั้น', () => {
  const claims = [{ text: 'query ซ้ำ 23 ครั้ง', evidence: ['E2'] }, GOOD.claims[0]!]
  expect(review({ ...GOOD, claims }, FACTS).supported?.claims).toEqual([GOOD.claims[0]!])
})

test('บทสรุปที่แต่งขึ้นทำให้ไม่มีคำอธิบายเลย แม้ข้ออื่นจะถูก', () => {
  const summary = { text: 'Redis ล่มทำให้ช้าลง 9.5 s', evidence: ['E2'] }
  expect(review({ ...GOOD, summary }, FACTS).supported).toBeNull()
})

test('ค่าของผู้ใช้ในข้อความผิดพลาดและชื่อคน deploy ไม่ถูกส่งให้ AI', () => {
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
