import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import { toRows } from '@vitthas/clickhouse'
import { DEFAULT_SAMPLING_POLICY, type ProjectConnection, type SamplingPolicy } from '@vitthas/contracts'
import { assembleTrace, decideSampling, type SamplingDecision, type Span } from '@vitthas/core'
import { schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import { createTestDatabases, TEST_SECRET } from '@vitthas/testing'
import { type App, createApp } from './app'
import { createAuth } from './auth'
import { createIngestEndpoint } from './context'

/* Runs over HTTP against the real app and real databases. The tests follow the order of a first install. */

const ORIGIN = 'http://vitthas.lan:3000'
const OWNER = {
  name: 'Dev',
  email: 'Dev@Example.com',
  password: 'correct-horse-battery',
  organization: 'Backend',
}

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App
let cookie = ''
let organization: string

const api = () => treaty(app, { headers: { cookie }, parseDate: false }).api
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.fetch(
    new Request(`${ORIGIN}/api${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', host: 'vitthas.lan:3000', origin: ORIGIN, ...headers },
      body: JSON.stringify(body),
    }),
  )
const get = (path: string) =>
  app.fetch(new Request(`${ORIGIN}/api${path}`, { headers: { cookie, host: 'vitthas.lan:3000' } }))
const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')

beforeAll(async () => {
  db = await createTestDatabases()
  const auth = createAuth(db.postgres, { secret: TEST_SECRET })
  app = createApp({
    ...db,
    auth,
    log: createLogger('test'),
    ingestEndpoint: createIngestEndpoint({ port: 4318 }),
  })
})
afterAll(() => db.drop())

describe('first install', () => {
  test('without any account, the web app knows to open the setup page', async () => {
    expect((await api().session.get()).data).toEqual({ needsSetup: true, user: null })
    expect((await api().projects.get()).status).toBe(401)
  })

  test('when two people submit the form at once, only one becomes the admin, with an organization ready to use', async () => {
    const responses = await Promise.all([
      post('/setup', OWNER),
      post('/setup', { ...OWNER, email: 'other@example.com' }),
    ])
    expect(responses.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([200, 409])
    expect(await db.postgres.$count(schema.user)).toBe(1)
    cookie = cookieOf(responses.find((r) => r.ok)!)
    const { data } = await api().session.get()
    expect(data).toMatchObject({ needsSetup: false, user: { isAdmin: true } })
    const { data: organizations } = await api().organizations.get()
    expect(organizations).toMatchObject([{ name: 'Backend', role: 'owner' }])
    organization = organizations![0]!.id
  })

  test('nobody can create an account by signing up', async () => {
    expect((await post('/auth/sign-up/email', OWNER)).status).toBe(400)
    const [owner] = await db.postgres.select().from(schema.user)
    const credentials = { email: owner!.email, password: OWNER.password }
    expect((await post('/auth/sign-in/email', credentials)).status).toBe(200)
  })

  test('another app on the same machine cannot change data for the user, even when the browser sends the cookie', async () => {
    const project = { name: 'From elsewhere' }
    const foreign = await post(`/organizations/${organization}/projects`, project, {
      cookie,
      origin: 'http://vitthas.lan:8080',
    })
    expect([foreign.status, await foreign.json()]).toMatchObject([403, { detail: expect.any(String) }])
    expect(await db.postgres.$count(schema.project)).toBe(0)
  })
})

describe('projects', () => {
  test('a duplicate name gets a new slug, and the API key is shown once, on creation', async () => {
    const create = () => api().organizations({ organization }).projects.post({ name: 'Talad Shop' })
    const first = await create()
    const second = await create()
    expect([first.data?.slug, second.data?.slug]).toEqual(['talad-shop', 'talad-shop-2'])
    expect(first.data?.apiKey.secret).toStartWith(first.data!.apiKey.prefix)
    const [stored] = await db.postgres.select().from(schema.apiKey)
    expect(JSON.stringify(stored)).not.toContain(first.data!.apiKey.secret)
  })

  test('without traces it says it is waiting, and an unknown slug gives 404', async () => {
    const { data } = await api().projects({ project: 'talad-shop' }).activity.get()
    expect(data).toEqual({ firstTrace: null, lastSeenAt: null })
    expect((await api().projects({ project: 'nope' }).activity.get()).status).toBe(404)
  })

  test('API keys can be created and revoked, and the receiver address matches the machine that serves the page', async () => {
    const project = api().projects({ project: 'talad-shop' })
    const { data: created } = await project['api-keys'].post({ name: 'production' })
    const response = await get('/projects/talad-shop/connection')
    const { endpoint, apiKeys } = (await response.json()) as ProjectConnection
    expect(endpoint).toBe('http://vitthas.lan:4318')
    expect(apiKeys.map((key) => key.name)).toEqual(['First key', 'production'])
    expect(JSON.stringify(apiKeys)).not.toContain(created!.secret)

    const other = api().projects({ project: 'talad-shop-2' })
    expect((await other['api-keys']({ key: created!.id }).delete()).status).toBe(404)
    expect((await project['api-keys']({ key: created!.id }).delete()).status).toBe(204)
    expect((await project.connection.get()).data?.apiKeys).toHaveLength(1)
  })
})

describe('telemetry', () => {
  const now = Date.now()
  const root: Span = {
    traceId: 'a'.repeat(32),
    spanId: 'b'.repeat(16),
    parentSpanId: null,
    name: 'GET /orders/:id',
    kind: 'server',
    startMs: now - 60_000,
    durationMs: 100,
    service: 'gateway',
    serviceVersion: '1.1.0',
    environment: 'default',
    framework: 'express',
    layer: 'request',
    native: 'HTTP request',
    failed: true,
    statusMessage: '',
    attributes: {
      'http.request.method': 'GET',
      'http.route': '/orders/:id',
      'http.response.status_code': '500',
    },
    exceptions: [
      {
        type: 'TypeError',
        message: '2026-12-25',
        stacktrace: 'TypeError: x\n    at get (/srv/src/orders.ts:3:1)',
      },
    ],
  }
  const downstream: Span = {
    ...root,
    spanId: 'c'.repeat(16),
    parentSpanId: root.spanId,
    service: 'orders',
    framework: 'nestjs',
    durationMs: 60,
    startMs: root.startMs + 20.5,
    failed: false,
    attributes: { ...root.attributes, 'http.response.status_code': '200' },
    exceptions: [],
  }
  const fast: Span = {
    ...root,
    traceId: 'd'.repeat(32),
    durationMs: 10,
    failed: false,
    attributes: { 'http.request.method': 'POST', 'http.route': '/pay', 'http.response.status_code': '201' },
    exceptions: [],
  }
  const job: Span = {
    ...fast,
    traceId: 'e'.repeat(32),
    service: 'mailer',
    framework: 'nestjs',
    layer: 'job',
    kind: 'consumer',
    name: 'send-receipt',
    durationMs: 5000,
    attributes: {},
  }
  const receipt: Span = {
    ...job,
    spanId: 'f'.repeat(16),
    parentSpanId: job.spanId,
    layer: 'db',
    kind: 'client',
    name: 'SELECT receipts',
    durationMs: 4000,
    attributes: { 'db.system.name': 'postgresql' },
  }
  const shop = () => api().projects({ project: 'talad-shop' })
  const received = async (spans: [Span, ...Span[]], sampling: SamplingDecision) => {
    const project = (await db.postgres.query.project.findFirst({ where: { slug: 'talad-shop' } }))!
    const rows = toRows(project.id, assembleTrace(spans), sampling)
    await db.clickhouse.insert('requests', rows.requests)
    await db.clickhouse.insert('spans', rows.spans)
    await db.clickhouse.insert('exceptions', rows.exceptions)
  }
  const kept: SamplingDecision = { keep: true, reason: 'baseline' }
  const dropped: SamplingDecision = { keep: false, reason: null }

  beforeAll(async () => {
    const project = (await db.postgres.query.project.findFirst({ where: { slug: 'talad-shop' } }))!
    await received([root, downstream], kept)
    await received([fast], dropped)
    await received([job, receipt], kept)
    const common = {
      projectId: project.id,
      service: 'gateway',
      environment: 'default',
      source: 'detected' as const,
    }
    await db.postgres.insert(schema.deployment).values([
      { ...common, version: '1.0.0', deployedAt: new Date(now - 3 * 3_600_000) },
      { ...common, version: '1.1.0', deployedAt: new Date(now - 120_000) },
    ])
  })

  test('services and routes come from traces without registration', async () => {
    const { data } = await api().projects.get()
    const project = data!.find((p) => p.slug === 'talad-shop')!
    expect(project.services).toEqual([
      { id: 'gateway', framework: 'express', kind: 'http' },
      { id: 'mailer', framework: 'nestjs', kind: 'worker' },
      { id: 'orders', framework: 'nestjs', kind: 'http' },
    ])
    expect(project.routes).toHaveLength(4)
  })

  test('the overview counts requests where they enter the system, without background jobs and downstream services', async () => {
    const { data } = await shop().overview.get({ query: { range: '1h' } })
    expect(data?.stats).toMatchObject({ count: 2, errorRate: 0.5 })
    expect(data?.previous).toBeNull()
    expect(data?.services.map((s) => [s.service, s.count])).toEqual([
      ['gateway', 2],
      ['mailer', 1],
      ['orders', 1],
    ])
    expect(data?.services[0]?.layers).toEqual({ request: 25 })
  })

  test('the service map shows who calls whom and which data stores they use, only in this project', async () => {
    const { data } = await shop()['service-map'].get({ query: { range: '1h' } })
    expect(data).toEqual({
      calls: [{ from: 'gateway', to: 'orders' }],
      stores: [{ service: 'mailer', system: 'postgresql' }],
    })
    const secondShop = api().projects({ project: 'talad-shop-2' })
    const other = await secondShop['service-map'].get({ query: { range: '1h' } })
    expect(other.data).toEqual({ calls: [], stores: [] })
  })

  test('the chart, the dots and the list show the same requests for every filter', async () => {
    const { data: all } = await shop().requests.get({ query: {} })
    const pay = all!.items.find((r) => r.path === '/pay')!
    const { data: projects } = await api().projects.get()
    const called = projects!.flatMap((p) => p.routes).find((r) => r.service === 'orders')!
    const filters = [
      { query: {}, expected: 2 },
      { query: { status: 'error' as const }, expected: 1 },
      { query: { status: 'ok' as const }, expected: 1 },
      { query: { q: 'get /ord' }, expected: 1 },
      { query: { q: 'D'.repeat(8) }, expected: 1 },
      { query: { q: '%' }, expected: 0 },
      { query: { route: pay.routeId }, expected: 1 },
      { query: { route: called.id }, expected: 1 },
      { query: { service: 'mailer' }, expected: 1 },
      { query: { service: 'orders' }, expected: 1 },
    ]
    for (const { query, expected } of filters) {
      const [requests, points, timeline] = await Promise.all([
        shop().requests.get({ query }),
        shop().points.get({ query }),
        shop().timeline.get({ query }),
      ])
      expect([query, requests.data?.total]).toEqual([query, expected])
      expect(points.data?.id).toHaveLength(expected)
      expect(timeline.data?.buckets.reduce((sum, b) => sum + b.count, 0)).toBe(expected)
    }
  })

  test('sorts by duration in both directions, selects an area on the chart, and goes back to the last page when past the end', async () => {
    const slow = await shop().requests.get({ query: { sort: 'duration' } })
    expect(slow.data?.items.map((r) => r.duration)).toEqual([100, 10])
    const fast = await shop().requests.get({ query: { sort: 'duration', order: 'asc' } })
    expect(fast.data?.items.map((r) => r.duration)).toEqual([10, 100])
    const region = await shop().requests.get({ query: { from: now - 90_000, to: now, min: 50 } })
    expect(region.data?.items.map((r) => r.id)).toEqual([root.traceId])
    const beyond = await shop().requests.get({ query: { page: 9 } })
    expect(beyond.data).toMatchObject({ page: 1, total: 2 })
  })

  test('a trace shows every span in time order, the error, and the deploy that is probably related', async () => {
    const { data } = await shop().traces({ trace: root.traceId }).get()
    expect(data?.trace).toMatchObject({ method: 'GET', status: 500, failed: true, sampled: true })
    expect(data?.spans.map((s) => [s.service, s.start, s.self])).toEqual([
      ['gateway', 0, 40],
      ['orders', 20.5, 60],
    ])
    expect(data?.spans[0]?.error).toMatchObject({ type: 'TypeError', message: '2026-12-25' })
    expect(data?.deploy).toMatchObject({ service: 'gateway', version: '1.1.0', previousVersion: '1.0.0' })
  })

  test('a trace that sampling dropped still shows its summary, and an unknown trace gives 404', async () => {
    const { data } = await shop().traces({ trace: fast.traceId }).get()
    expect(data).toMatchObject({ trace: { sampled: false }, spans: [] })
    expect(
      (
        await shop()
          .traces({ trace: 'f'.repeat(32) })
          .get()
      ).status,
    ).toBe(404)
  })

  test('the first version seen does not count as a deploy', async () => {
    const { data } = await shop().timeline.get({ query: { range: '6h' } })
    expect(data?.deploys.map((d) => d.version)).toEqual(['1.1.0'])
  })

  test('a request and the job it queued are one trace, about the request unless sampling only kept the job', async () => {
    const add: Span = { ...fast, spanId: '1'.repeat(16), parentSpanId: fast.spanId, kind: 'producer' }
    const charge: Span = {
      ...job,
      spanId: '2'.repeat(16),
      parentSpanId: add.spanId,
      startMs: job.startMs + 9,
    }
    const receivedIn = (traceId: string, sampling: SamplingDecision) =>
      received(
        [
          { ...fast, traceId },
          { ...add, layer: 'external', traceId },
        ],
        sampling,
      ).then(() => received([{ ...charge, traceId }], kept))
    const [both, onlyJob] = ['3'.repeat(32), '4'.repeat(32)]
    await receivedIn(both, kept)
    await receivedIn(onlyJob, dropped)

    const whole = await shop().traces({ trace: both }).get()
    expect(whole.data?.trace).toMatchObject({ method: 'POST', path: '/pay', duration: 10 })
    expect(whole.data?.spans.map((s) => [s.layer, s.queued])).toEqual([
      ['request', false],
      ['external', false],
      ['job', true],
    ])
    const part = await shop().traces({ trace: onlyJob }).get()
    expect(part.data?.trace).toMatchObject({ method: 'JOB', duration: 5000 })
    expect(part.data?.spans.map((s) => [s.layer, s.queued])).toEqual([['job', false]])
  })
})

describe('sampling', () => {
  const policy: SamplingPolicy = { keepErrors: false, slowMs: 400, baselinePercent: 25 }
  const sampling = () => api().projects({ project: 'talad-shop-2' }).sampling

  test('a new project keeps every trace, saved settings read back, and other projects are not affected', async () => {
    expect((await sampling().get()).data).toEqual(DEFAULT_SAMPLING_POLICY)
    expect((await sampling().put(policy)).status).toBe(204)
    expect((await sampling().get()).data).toEqual(policy)
    const other = await api().projects({ project: 'talad-shop' }).sampling.get()
    expect(other.data).toEqual(DEFAULT_SAMPLING_POLICY)
    expect((await sampling().put({ ...policy, baselinePercent: 101 })).status).toBe(422)
  })

  test('the preview matches what the receiver really decides for every trace', async () => {
    const project = (await db.postgres.query.project.findFirst({ where: { slug: 'talad-shop-2' } }))!
    const request: Span = {
      traceId: '',
      spanId: 'b'.repeat(16),
      parentSpanId: null,
      name: 'GET /orders',
      kind: 'server',
      startMs: Date.now() - 60_000,
      durationMs: 100,
      service: 'gateway',
      serviceVersion: '',
      environment: 'default',
      framework: 'express',
      layer: 'request',
      native: '',
      failed: false,
      statusMessage: '',
      attributes: {},
      exceptions: [],
    }
    // Every trace passes two services. The failures and slowness are in the downstream one.
    const traces = Array.from({ length: 2_000 }, (_, i) => {
      const traceId = crypto.randomUUID().replaceAll('-', '')
      const slow = { durationMs: i % 5 === 0 ? 900 : 50, failed: i % 7 === 0 }
      return assembleTrace([
        { ...request, traceId },
        { ...request, traceId, spanId: 'c'.repeat(16), parentSpanId: request.spanId, ...slow },
      ])
    })
    const dropped = { keep: false, reason: null } as const
    await db.clickhouse.insert(
      'requests',
      traces.flatMap((trace) => toRows(project.id, trace, dropped).requests),
    )

    for (const tried of [policy, { ...policy, keepErrors: true }, { ...policy, baselinePercent: 0 }]) {
      const decisions = traces.map((trace) => ({
        failed: trace.requests.some((r) => r.failed),
        reason: decideSampling(trace, tried).reason,
      }))
      const count = (reason: string | null) => decisions.filter((d) => d.reason === reason).length
      expect((await sampling().preview.post(tried)).data).toEqual({
        total: 2_000,
        errors: count('error'),
        slow: count('slow'),
        baseline: count('baseline'),
        dropped: count(null),
        errorsTotal: decisions.filter((d) => d.failed).length,
        errorsLost: decisions.filter((d) => d.failed && !d.reason).length,
      })
    }
  })
})
