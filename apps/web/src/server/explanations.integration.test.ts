import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import { AiSetting, type Evidence, type SaveAiSettingInput } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import { createTestDatabases, createTestProject, startAiServer, TEST_SECRET } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { type App, createApp } from './app'
import { createAuth } from './auth'

const ADMIN = {
  name: 'Dev',
  email: 'dev@example.com',
  password: 'correct-horse-battery',
  organization: 'Backend',
}
const QUERY: Evidence = {
  id: 'E1',
  type: 'repeated_query',
  traceId: 'a'.repeat(32),
  statement: 'SELECT * FROM products WHERE id = ?',
  count: 41,
  totalMs: 1230,
}
const cited = { evidence: ['E1'], text: 'One request runs the same query 41 times' }
const CONTENT = { claims: [cited], summary: cited, nextSteps: [], unknowns: [] }

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App
let cookie = ''
let issueId = ''

const api = () => treaty(app, { headers: { cookie }, parseDate: false }).api
const explanation = (project = 'shop', issue = issueId) =>
  api().projects({ project }).issues({ issue }).explanation
const detailOf = (error: { value: unknown } | null) => (error?.value as { detail?: string })?.detail

const ai = startAiServer(({ model }) =>
  model === 'gone' ? new Response(null, { status: 404 }) : { ready: true },
)
const COMPATIBLE: SaveAiSettingInput = {
  provider: 'compatible',
  model: 'llama',
  apiKey: 'my-secret-key',
  baseUrl: ai.baseUrl,
}

beforeAll(async () => {
  db = await createTestDatabases()
  app = createApp({
    ...db,
    auth: createAuth(db.postgres, { secret: TEST_SECRET }),
    log: createLogger('test'),
    ingestEndpoint: () => '',
  })
  const { response } = await api().setup.post(ADMIN)
  cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
  const { project } = await createTestProject(db.postgres, 'Shop')
  await createTestProject(db.postgres, 'Other')
  const [issue] = await db.postgres
    .insert(schema.issue)
    .values({
      projectId: project.id,
      kind: 'repeated_query',
      fingerprint: 'f1',
      title: 'GET /orders repeats a query',
      service: 'shop',
      evidence: [QUERY],
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
    })
    .returning({ id: schema.issue.id })
  issueId = issue!.id
})
afterAll(async () => {
  await ai.stop()
  await db.drop()
})

describe('AI settings', () => {
  test('without a connection the issue page opens, but no explanation can be requested', async () => {
    expect((await api().settings.ai.get()).data).toEqual({ connected: null })
    expect((await explanation().get()).data).toEqual({ ai: null, explanation: null, attempt: null })
    const { status, error } = await explanation().post()
    expect([status, detailOf(error)]).toEqual([409, expect.stringContaining('AI is not connected')])
  })

  test('settings that do not work are not saved, and the answer says what to fix', async () => {
    const failed = await api().settings.ai.put({ ...COMPATIBLE, model: 'gone' })
    expect([failed.status, detailOf(failed.error)]).toEqual([422, expect.stringContaining('model name')])
    const noKey = await api().settings.ai.put({ ...COMPATIBLE, provider: 'openai', apiKey: '' })
    expect([noKey.status, detailOf(noKey.error)]).toEqual([422, expect.stringContaining('API key')])
    const noAddress = await api().settings.ai.put({ ...COMPATIBLE, baseUrl: 'localhost:11434' })
    expect(noAddress.status).toBe(422)
    expect((await api().settings.ai.get()).data).toEqual({ connected: null })
  })

  test('the API key is never sent back, and the model can change without entering the key again', async () => {
    const saved = await api().settings.ai.put(COMPATIBLE)
    expect(saved.data).toEqual({
      provider: 'compatible',
      model: 'llama',
      baseUrl: ai.baseUrl,
      hasApiKey: true,
    })
    const changed = await api().settings.ai.put({ ...COMPATIBLE, model: 'qwen', apiKey: '' })
    expect(JSON.stringify([changed.data, (await api().settings.ai.get()).data])).not.toContain(
      'my-secret-key',
    )
    expect(await db.settings.read(AiSetting)).toMatchObject({ model: 'qwen', apiKey: 'my-secret-key' })
  })

  test('the saved key is not sent to a new address', async () => {
    const elsewhere = startAiServer(() => ({ ready: true }))
    const { baseUrl } = elsewhere
    expect((await api().settings.ai.put({ ...COMPATIBLE, apiKey: '', baseUrl })).data).toMatchObject({
      hasApiKey: false,
    })
    await elsewhere.stop()
    await api().settings.ai.put(COMPATIBLE)
  })

  test('people who are not the admin cannot see or change the connection', async () => {
    const asAdmin = (isAdmin: boolean) =>
      db.postgres.update(schema.user).set({ isAdmin }).where(eq(schema.user.email, ADMIN.email))
    await asAdmin(false)
    expect((await api().settings.ai.get()).status).toBe(403)
    expect((await api().settings.ai.put(COMPATIBLE)).status).toBe(403)
    expect((await api().settings.ai.delete()).status).toBe(403)
    await asAdmin(true)
  })
})

describe('explanation of an issue', () => {
  const finish = (outcome: Partial<typeof schema.issueExplanation.$inferInsert>) =>
    db.postgres
      .update(schema.issueExplanation)
      .set({ ...outcome, completedAt: new Date() })
      .where(eq(schema.issueExplanation.status, 'pending'))

  test('several people asking at once ask the AI only once', async () => {
    const replies = await Promise.all([explanation().post(), explanation().post(), explanation().post()])
    for (const { data } of replies)
      expect(data).toMatchObject({ explanation: null, attempt: { status: 'pending', model: 'llama' } })
    expect(await db.postgres.$count(schema.issueExplanation)).toBe(1)
  })

  test('the explanation comes with the evidence the AI saw, even after the issue values moved on', async () => {
    await finish({ status: 'ready', content: CONTENT })
    const change = (evidence: Evidence[]) =>
      db.postgres.update(schema.issue).set({ evidence }).where(eq(schema.issue.id, issueId))

    await change([{ ...QUERY, count: 50 }])
    expect((await explanation().get()).data).toMatchObject({
      explanation: { content: CONTENT, evidence: [{ count: 41 }], outdated: false },
      attempt: null,
    })
    await change([QUERY, { ...QUERY, id: 'E2', statement: 'SELECT 1' }])
    expect((await explanation().get()).data?.explanation?.outdated).toBe(true)
  })

  test('when a new request fails, the previous explanation stays readable', async () => {
    await explanation().post()
    await finish({ status: 'failed', error: 'The AI provider is having problems' })
    expect((await explanation().get()).data).toMatchObject({
      explanation: { content: CONTENT },
      attempt: { status: 'failed', error: 'The AI provider is having problems' },
    })
  })

  test('explanations of issues in another project cannot be requested or read', async () => {
    expect((await explanation('other').get()).status).toBe(404)
    expect((await explanation('other').post()).status).toBe(404)
  })
})
