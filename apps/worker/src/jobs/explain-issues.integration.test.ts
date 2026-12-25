import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test'
import { AiSetting, type Evidence } from '@vitthas/contracts'
import { createProject, schema } from '@vitthas/postgres'
import { createTestDatabases, startAiServer } from '@vitthas/testing'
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
const cited = { evidence: ['E1'], text: '`SELECT * FROM products WHERE id = ?`' }
const ANSWER = { claims: [cited], summary: cited, nextSteps: [cited], unknowns: [] }

type Team = Awaited<ReturnType<typeof createTeam>>
type Reply = Parameters<typeof startAiServer>[0]

let db: Awaited<ReturnType<typeof createTestDatabases>>
let shop: Team
let bank: Team
const servers: ReturnType<typeof startAiServer>[] = []

/** An organization with one project and one issue. */
async function createTeam(name: string) {
  const [organization] = await db.postgres.insert(schema.organization).values({ name }).returning()
  const { project } = await createProject(db.postgres, { organizationId: organization!.id, name })
  const [issue] = await db.postgres
    .insert(schema.issue)
    .values({
      projectId: project.id,
      kind: 'repeated_query',
      fingerprint: 'f1',
      title: 'GET /orders repeats a query',
      service: 'api',
      evidence: EVIDENCE,
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
    })
    .returning()
  const settings = db.settings.of(organization!.id)

  return {
    async connect(reply: Reply) {
      const server = startAiServer(reply)
      servers.push(server)
      const { baseUrl } = server
      await settings.save(AiSetting, { provider: 'compatible', model: name, apiKey: null, baseUrl })
      return server
    },
    disconnect: () => settings.remove(AiSetting),
    /** Someone in the organization asks for an explanation. */
    async request() {
      const [row] = await db.postgres
        .insert(schema.issueExplanation)
        .values({ issueId: issue!.id, provider: 'compatible', model: name, evidence: EVIDENCE })
        .returning()
      return () => db.postgres.query.issueExplanation.findFirst({ where: { id: row!.id } })
    },
  }
}

beforeAll(async () => {
  db = await createTestDatabases()
  ;[shop, bank] = await Promise.all([createTeam('shop'), createTeam('bank')])
})
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop()))
})
afterAll(() => db.drop())

const run = (signal?: AbortSignal) => explainIssues.run(testContext(db, signal && { signal }))

test('a waiting request gets its explanation with the model and the tokens it used', async () => {
  const { requests } = await shop.connect(() => ANSWER)
  const explanation = await shop.request()
  await run()
  expect(await explanation()).toMatchObject({
    status: 'ready',
    model: 'shop',
    content: ANSWER,
    inputTokens: 100,
    outputTokens: 50,
    completedAt: expect.any(Date),
  })
  await run()
  expect(requests).toHaveLength(1)
})

test('when the provider rejects the key people see what to fix, and it is not called again by itself', async () => {
  const { requests } = await shop.connect(() => new Response(null, { status: 401 }))
  const explanation = await shop.request()
  await run()
  await run()
  expect(await explanation()).toMatchObject({
    status: 'failed',
    content: null,
    error: expect.stringContaining('API key'),
  })
  expect(requests).toHaveLength(1)
})

test('each organization is explained by its own provider', async () => {
  const [forShop, forBank] = [await shop.connect(() => ANSWER), await bank.connect(() => ANSWER)]
  const explanations = [await shop.request(), await bank.request()]
  await run()
  expect(await Promise.all(explanations.map((explanation) => explanation()))).toMatchObject([
    { status: 'ready', model: 'shop' },
    { status: 'ready', model: 'bank' },
  ])
  expect([forShop.requests.length, forBank.requests.length]).toEqual([1, 1])
})

test('a request does not hang or use the key of another organization after AI is disconnected', async () => {
  const { requests } = await bank.connect(() => ANSWER)
  await shop.disconnect()
  const explanation = await shop.request()
  await run()
  expect(await explanation()).toMatchObject({
    status: 'failed',
    error: expect.stringContaining('disconnected'),
  })
  expect(requests).toHaveLength(0)
})

test('an organization with a slow model does not hold up one that asks later', async () => {
  const slow = Promise.withResolvers<typeof ANSWER>()
  const asked = Promise.withResolvers<void>()
  const { requests } = await shop.connect(() => {
    asked.resolve()
    return slow.promise
  })
  await bank.connect(() => {
    // The run ends only after both are done, so the slow one may answer now
    slow.resolve(ANSWER)
    return ANSWER
  })
  const slowExplanation = await shop.request()
  const running = run()
  await asked.promise
  const quickExplanation = await bank.request()
  await running
  expect(await quickExplanation()).toMatchObject({ status: 'ready' })
  expect(await slowExplanation()).toMatchObject({ status: 'ready' })
  expect(requests).toHaveLength(1)
})

test('a worker that stops while waiting for AI continues after it starts again', async () => {
  const stopping = new AbortController()
  const { stop } = await shop.connect(() => {
    stopping.abort()
    return Bun.sleep(60_000).then(() => ANSWER)
  })
  const explanation = await shop.request()
  await expect(run(stopping.signal)).rejects.toThrow(DOMException)
  expect(await explanation()).toMatchObject({ status: 'pending', completedAt: null })

  await stop()
  await shop.connect(() => ANSWER)
  await run()
  expect(await explanation()).toMatchObject({ status: 'ready' })
})
