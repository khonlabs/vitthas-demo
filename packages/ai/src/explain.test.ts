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
const subject = { kind: 'latency_regression' as const, title: 'POST /orders got slower', evidence }

const grounded: Explanation = {
  claims: [{ evidence: ['E2'], text: 'One request runs the same query 41 times' }],
  summary: { evidence: ['E1', 'E2'], text: 'The p95 rose to 1.48 s because a query repeats 41 times' },
  nextSteps: [{ evidence: ['E2'], text: 'Combine them into one query with `WHERE id IN (...)`' }],
  unknowns: ['Whether the table has an index'],
}
const invented: Explanation = {
  ...grounded,
  summary: { evidence: ['E1'], text: 'The p95 rose to 3.2 s because `redis-cache` went down' },
}

/** A model that gives these answers in order */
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

test('an explanation with evidence for every statement passes the first time', async () => {
  const model = modelAnswering(grounded)
  expect(await explain(model, subject)).toEqual({
    content: grounded,
    inputTokens: 100,
    outputTokens: 50,
    problems: [],
  })
})

test('the model can only cite evidence ids of this issue', async () => {
  const model = modelAnswering(grounded)
  await explain(model, subject)
  expect(JSON.stringify(model.doGenerateCalls[0]!.responseFormat)).toContain('"enum":["E1","E2"]')
})

test('an invented answer is sent back with what is missing from the evidence', async () => {
  const model = modelAnswering(invented, grounded)
  const explained = await explain(model, subject)
  expect(conversation(model, 1)).toContain('redis-cache, 3.2 s')
  expect(explained.content).toEqual(grounded)
  expect(explained).toMatchObject({ inputTokens: 200, outputTokens: 100 })
})

test('inventing twice gives no explanation', async () => {
  await expect(explain(modelAnswering(invented, invented), subject)).rejects.toBeInstanceOf(UngroundedError)
})

test('an invented statement is dropped and the others stay', async () => {
  const extra = { evidence: ['E1'], text: 'There were 12,000 requests' }
  const model = modelAnswering({ ...grounded, claims: [...grounded.claims, extra] })
  const { content, problems } = await explain(model, subject)
  expect(content.claims).toEqual(grounded.claims)
  expect(problems).toHaveLength(1)
})
