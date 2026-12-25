import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test'
import { AiSetting, type Evidence } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { createTestDatabases, createTestProject, startAiServer } from '@vitthas/testing'
import { testContext } from '../test-context'
import { explainIssues } from './explain-issues'

const EVIDENCE: Evidence[] = [
  {
    id: 'E1',
    type: 'repeated_query',
    traceId: 'a'.repeat(32),
    statement: 'SELECT * FROM products WHERE id = ?',
    count: 41,
    totalMs: 1230,
  },
]
const cited = { evidence: ['E1'], text: 'One request runs the same query 41 times' }
const ANSWER = { claims: [cited], summary: cited, nextSteps: [cited], unknowns: [] }

let db: Awaited<ReturnType<typeof createTestDatabases>>
let issueId: string
let ai: ReturnType<typeof startAiServer> | undefined

beforeAll(async () => {
  db = await createTestDatabases()
  const { project } = await createTestProject(db.postgres)
  const [issue] = await db.postgres
    .insert(schema.issue)
    .values({
      projectId: project.id,
      kind: 'repeated_query',
      fingerprint: 'f1',
      title: 'GET /orders repeats a query',
      service: 'shop',
      evidence: EVIDENCE,
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
    })
    .returning({ id: schema.issue.id })
  issueId = issue!.id
})
afterEach(() => ai?.stop())
afterAll(() => db.drop())

async function connectTo(reply: Parameters<typeof startAiServer>[0]) {
  ai = startAiServer(reply)
  const { baseUrl } = ai
  await db.settings.save(AiSetting, { provider: 'compatible', model: 'llama', apiKey: null, baseUrl })
  return ai
}

/** The user asks for an explanation */
async function request() {
  const [row] = await db.postgres
    .insert(schema.issueExplanation)
    .values({ issueId, provider: 'compatible', model: 'llama', evidence: EVIDENCE })
    .returning({ id: schema.issueExplanation.id })
  return () => db.postgres.query.issueExplanation.findFirst({ where: { id: row!.id } })
}

const run = (signal?: AbortSignal) => explainIssues.run(testContext(db, signal && { signal }))

test('a waiting request gets an explanation, with the model and the tokens it used', async () => {
  const { requests } = await connectTo(() => ANSWER)
  const explanation = await request()
  await run()
  expect(await explanation()).toMatchObject({
    status: 'ready',
    model: 'llama',
    content: ANSWER,
    inputTokens: 100,
    outputTokens: 50,
    completedAt: expect.any(Date),
  })
  await run()
  expect(requests).toHaveLength(1)
})

test('when the provider rejects the key, the user sees what to fix and it is not called again', async () => {
  const { requests } = await connectTo(() => new Response(null, { status: 401 }))
  const explanation = await request()
  await run()
  await run()
  expect(await explanation()).toMatchObject({
    status: 'failed',
    content: null,
    error: expect.stringContaining('API key'),
  })
  expect(requests).toHaveLength(1)
})

test('when the owner disconnects the AI after someone asked, the request does not hang', async () => {
  await db.settings.remove(AiSetting)
  const explanation = await request()
  await run()
  expect(await explanation()).toMatchObject({
    status: 'failed',
    error: expect.stringContaining('disconnected'),
  })
})

test('a worker that stopped while waiting for the AI continues after a restart', async () => {
  const stopping = new AbortController()
  await connectTo(() => {
    stopping.abort()
    return Bun.sleep(60_000).then(() => ANSWER)
  })
  const explanation = await request()
  await expect(run(stopping.signal)).rejects.toThrow(DOMException)
  expect(await explanation()).toMatchObject({ status: 'pending', completedAt: null })

  await ai?.stop()
  await connectTo(() => ANSWER)
  await run()
  expect(await explanation()).toMatchObject({ status: 'ready' })
})
