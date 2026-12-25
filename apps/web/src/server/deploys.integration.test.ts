import { afterAll, beforeAll, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import type { Evidence } from '@vitthas/contracts'
import type { Span } from '@vitthas/core'
import { schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import {
  createTestDatabases,
  createTestProject,
  exceptionIn,
  requestSpan,
  storeTraces,
  TEST_SECRET,
} from '@vitthas/testing'
import { type App, createApp } from './app'
import { createAuth } from './auth'
import { createIngestEndpoint } from './context'

/* Deploys, what got worse after them, and issues, tested through the API with real databases */

const MINUTE = 60_000
const NOW = Date.now()
const DEPLOYED = 60

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App
let cookie = ''
let projectId: string
let organization: string
let deployId: string
let routeId: string
let errorFingerprint: string

const shop = () => treaty(app, { headers: { cookie }, parseDate: false }).api.projects({ project: 'shop' })

/** `count` requests between `from` and `to` minutes ago */
const traffic = (count: number, from: number, to: number, span: Partial<Span>) =>
  storeTraces(
    db.clickhouse,
    projectId,
    Array.from({ length: count }, (_, i) => [
      requestSpan({ ...span, startMs: NOW - (from + ((to - from) * i) / count) * MINUTE }),
    ]),
  )

type NewIssue = Partial<typeof schema.issue.$inferInsert>

/** An issue the worker has already saved */
async function saved(issue: NewIssue) {
  const [row] = await db.postgres
    .insert(schema.issue)
    .values({
      projectId,
      kind: 'latency_regression',
      fingerprint: crypto.randomUUID(),
      title: 'GET /orders got slower',
      service: 'shop',
      routeId,
      evidence: [],
      suspectDeploymentId: deployId,
      firstSeenAt: new Date(NOW - DEPLOYED * MINUTE),
      lastSeenAt: new Date(NOW),
      ...issue,
    })
    .returning({ id: schema.issue.id })
  return row!.id
}

beforeAll(async () => {
  db = await createTestDatabases()
  app = createApp({
    ...db,
    auth: createAuth(db.postgres, { secret: TEST_SECRET }),
    log: createLogger('test'),
    ingestEndpoint: createIngestEndpoint({ port: 4318 }),
  })
  const owner = await app.fetch(
    new Request('http://vitthas.lan/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Dev',
        email: 'dev@example.com',
        password: 'correct-horse-battery',
        organization: 'Dev',
      }),
    }),
  )
  cookie = owner.headers.getSetCookie().join('; ')
  const { project } = await createTestProject(db.postgres, 'Shop')
  projectId = project.id
  organization = project.organizationId
  const [first] = await traffic(30, 110, DEPLOYED, { durationMs: 50, serviceVersion: '1.0.0' })
  routeId = first!.requests[0]!.route.id
  await traffic(30, DEPLOYED - 5, 1, { durationMs: 200, serviceVersion: '1.1.0' })
  const [failed] = await traffic(1, 1, 0, {
    failed: true,
    serviceVersion: '1.1.0',
    exceptions: [exceptionIn('pay')],
  })
  errorFingerprint = failed!.exceptions[0]!.fingerprint
  const [old, deploy] = await db.postgres
    .insert(schema.deployment)
    .values(
      [
        { version: '1.0.0', minutesAgo: 110 },
        { version: '1.1.0', minutesAgo: DEPLOYED },
      ].map(({ version, minutesAgo }) => ({
        projectId,
        service: 'shop',
        environment: 'production',
        source: 'detected' as const,
        version,
        deployedAt: new Date(NOW - minutesAgo * MINUTE),
      })),
    )
    .returning({ id: schema.deployment.id })
  expect(old).toBeDefined()
  deployId = deploy!.id
})
afterAll(() => db.drop())

test('a deploy tells which routes got slower and by how much, and which errors started after it', async () => {
  const exception: Evidence = {
    id: 'E1',
    type: 'exception',
    traceId: 'a'.repeat(32),
    fingerprint: errorFingerprint,
    exceptionType: 'TypeError',
    message: 'boom',
    thrownIn: 'pay',
    count: 1,
    stack: [],
  }
  await saved({ kind: 'error', fingerprint: errorFingerprint, evidence: [exception] })

  const { data: list } = await shop().deploys.get({ query: {} })
  expect(list).toMatchObject([
    {
      deploy: { version: '1.1.0', previousVersion: '1.0.0' },
      windowMinutes: 120,
      routes: [
        { routeId, verdict: 'slower', before: { count: 30, p95: 50 }, after: { count: 31, p95: 200 } },
      ],
      newErrors: [{ fingerprint: errorFingerprint, type: 'TypeError', count: 1 }],
    },
  ])
  const { data: detail } = await shop().deploys({ deploy: deployId }).get()
  expect(detail?.routes).toEqual(list![0]!.routes)
  expect((await shop().deploys.get({ query: { service: 'other' } })).data).toEqual([])
  expect((await shop().deploys({ deploy: crypto.randomUUID() }).get()).status).toBe(404)
})

test('the overview shows only what is still bad in the period and not resolved yet', async () => {
  const insights = async (query = {}) => (await shop().insights.get({ query })).data
  expect(await insights()).toEqual([])

  const span: Evidence = {
    id: 'E1',
    type: 'span',
    traceId: 'b'.repeat(32),
    spanId: 'c'.repeat(16),
    label: 'x',
    durationMs: 1,
  }
  const lastSeenAt = new Date(NOW - 3 * 60 * MINUTE)
  const id = await saved({ evidence: [span], lastSeenAt })
  expect(await insights({ range: '1h' })).toEqual([])
  expect(await insights()).toMatchObject([
    { deploy: { id: deployId }, route: { routeId, verdict: 'slower' }, sampleTraceId: span.traceId },
  ])
  expect(await insights({ service: 'other' })).toEqual([])

  const { data: summaries } = await treaty(app, { headers: { cookie } })
    .api.organizations({ organization })
    .summaries.get({ query: { range: '6h' } })
  expect(summaries).toMatchObject([{ slug: 'shop', insights: [{ route: { routeId } }] }])

  await shop().issues({ issue: id }).patch({ status: 'resolved' })
  expect(await insights()).toEqual([])
})

test('issues of every kind are in one list, their status can change, and it shows who resolved them', async () => {
  const id = await saved({ kind: 'repeated_query', suspectDeploymentId: null })
  const { data: list } = await shop().issues.get({ query: {} })
  expect(list?.map((issue) => issue.kind).sort()).toEqual(['error', 'latency_regression', 'repeated_query'])
  expect(list?.find((issue) => issue.kind === 'error')?.suspectDeploy).toMatchObject({ version: '1.1.0' })

  expect((await shop().issues({ issue: id }).patch({ status: 'resolved' })).status).toBe(204)
  const row = await db.postgres.query.issue.findFirst({ where: { id } })
  const owner = await db.postgres.query.user.findFirst()
  expect(row).toMatchObject({ resolvedAt: expect.any(Date), resolvedBy: owner!.id })

  await shop().issues({ issue: id }).patch({ status: 'open' })
  expect((await shop().issues({ issue: id }).get()).data).toMatchObject({
    status: 'open',
    suspectDeploy: null,
  })
})

test('issues of another project cannot be opened or changed', async () => {
  const other = (await createTestProject(db.postgres, 'Other')).project.id
  const id = await saved({ projectId: other, suspectDeploymentId: null })
  expect((await shop().issues({ issue: id }).get()).status).toBe(404)
  expect((await shop().issues({ issue: id }).patch({ status: 'resolved' })).status).toBe(404)
})
