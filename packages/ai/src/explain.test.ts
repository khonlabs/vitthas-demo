import { expect, test } from 'bun:test'
import type { Evidence, Explanation } from '@vitthas/contracts'
import { MockLanguageModelV4 } from 'ai/test'
import { explain } from './explain'
import { UngroundedError } from './failure'

const evidence: Evidence[] = [
  {
    id: 'E1',
    type: 'metric',
    metric: 'p95',
    label: 'POST /orders',
    unit: 'ms',
    before: 210,
    after: 1480,
    sampleSize: { before: 900, after: 850 },
  },
  {
    id: 'E2',
    type: 'repeated_query',
    traceId: 'a'.repeat(32),
    statement: 'SELECT * FROM products WHERE id = ?',
    count: 41,
    totalMs: 1230,
  },
]
const subject = { kind: 'latency_regression' as const, title: 'POST /orders ช้าลง', evidence }

const grounded: Explanation = {
  claims: [{ evidence: ['E2'], text: 'คำขอเดียวส่ง query เดียวกัน 41 ครั้ง' }],
  summary: { evidence: ['E1', 'E2'], text: 'p95 ขึ้นเป็น 1.48 s เพราะส่ง query ซ้ำ 41 ครั้ง' },
  nextSteps: [{ evidence: ['E2'], text: 'รวมเป็น query เดียวด้วย `WHERE id IN (...)`' }],
  unknowns: ['ยังไม่รู้ว่าตารางมี index หรือไม่'],
}
const invented: Explanation = {
  ...grounded,
  summary: { evidence: ['E1'], text: 'p95 ขึ้นเป็น 3.2 s เพราะ `redis-cache` ล่ม' },
}

/** โมเดลที่ตอบตามลำดับที่กำหนด */
const modelAnswering = (...answers: Explanation[]) =>
  new MockLanguageModelV4({
    doGenerate: answers.map((answer) => ({
      content: [{ type: 'text', text: JSON.stringify(answer) }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 50, text: 50, reasoning: 0 },
      },
      warnings: [],
    })),
  })

const conversation = (model: MockLanguageModelV4, call: number) =>
  JSON.stringify(model.doGenerateCalls[call]!.prompt)

test('คำอธิบายที่หลักฐานรองรับทุกข้อผ่านในครั้งเดียว', async () => {
  const model = modelAnswering(grounded)
  expect(await explain(model, subject)).toEqual({
    content: grounded,
    inputTokens: 100,
    outputTokens: 50,
    problems: [],
  })
})

test('โมเดลถูกบังคับให้อ้างได้เฉพาะรหัสหลักฐานของปัญหานี้', async () => {
  const model = modelAnswering(grounded)
  await explain(model, subject)
  expect(JSON.stringify(model.doGenerateCalls[0]!.responseFormat)).toContain('"enum":["E1","E2"]')
})

test('คำตอบที่แต่งขึ้นถูกส่งกลับไปแก้พร้อมบอกว่าอะไรไม่มีในหลักฐาน', async () => {
  const model = modelAnswering(invented, grounded)
  const explained = await explain(model, subject)
  expect(conversation(model, 1)).toContain('redis-cache, 3.2 s')
  expect(explained.content).toEqual(grounded)
  expect(explained).toMatchObject({ inputTokens: 200, outputTokens: 100 })
})

test('แต่งขึ้นซ้ำสองครั้งไม่ได้คำอธิบาย', async () => {
  expect(explain(modelAnswering(invented, invented), subject)).rejects.toBeInstanceOf(UngroundedError)
})

test('ข้อที่แต่งขึ้นถูกตัดออกโดยข้ออื่นยังอยู่', async () => {
  const extra = { evidence: ['E1'], text: 'มีคำขอเข้ามา 12,000 ครั้ง' }
  const model = modelAnswering({ ...grounded, claims: [...grounded.claims, extra] })
  const { content, problems } = await explain(model, subject)
  expect(content.claims).toEqual(grounded.claims)
  expect(problems).toHaveLength(1)
})
