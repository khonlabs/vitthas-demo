import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import type { AlertCondition } from '@vitthas/contracts'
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
import { eq } from 'drizzle-orm'
import { type App, createApp } from './app'
import { createAuth } from './auth'
import { createIngestEndpoint } from './context'

const MINUTE = 60_000
const NOW = Date.now()

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App
let cookie = ''
let project: { id: string; slug: string }

const shop = () =>
  treaty(app, { headers: { cookie }, parseDate: false }).api.projects({ project: project.slug })

type Traffic = { path: string; count: number; durationMs?: number; failed?: boolean; service?: string }

/** Requests over the last half hour. */
const traffic = ({ path, count, durationMs = 100, failed = false, service }: Traffic) =>
  storeTraces(
    db.clickhouse,
    project.id,
    Array.from({ length: count }, (_, i) => [
      requestSpan({
        startMs: NOW - 30 * MINUTE + (i * 29 * MINUTE) / count,
        durationMs,
        failed,
        ...(service && { service }),
        attributes: { 'http.route': path },
        exceptions: failed ? [exceptionIn('ping')] : [],
      }),
    ]),
  )

const matchedBy = async (paths: string[]) => {
  const { data } = await shop()['health-checks'].preview.post({ paths })
  return data!.map(({ path }) => path).toSorted()
}

beforeAll(async () => {
  db = await createTestDatabases()
  app = createApp({
    ...db,
    auth: createAuth(db.postgres, { secret: TEST_SECRET }),
    log: createLogger('test'),
    ingestEndpoint: createIngestEndpoint({ port: 4318 }),
  })
  const signedUp = await app.fetch(
    new Request('http://localhost/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', host: 'localhost', origin: 'http://localhost' },
      body: JSON.stringify({
        name: 'Dev',
        email: 'dev@example.com',
        password: 'correct-horse-battery',
        organization: 'Team',
      }),
    }),
  )
  cookie = signedUp.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
})
beforeEach(async () => {
  project = (await createTestProject(db.postgres, 'Shop')).project
})
afterAll(() => db.drop())

test('a new project leaves health checks out of every number, and says how many there were', async () => {
  await traffic({ path: '/orders', count: 10 })
  await traffic({ path: '/health', count: 200, durationMs: 1 })
  await traffic({ path: '/health', count: 3, durationMs: 1, failed: true })

  const { data: overview } = await shop().overview.get({ query: {} })
  expect(overview).toMatchObject({
    stats: { count: 10, p50: 100, errorRate: 0 },
    services: [{ service: 'shop', count: 10, p50: 100 }],
    healthChecks: { count: 203, failures: 3 },
  })
  const { data: timeline } = await shop().timeline.get({ query: {} })
  expect(timeline!.buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(10)
  expect((await shop().points.get({ query: {} })).data?.total).toBe(10)
  expect((await shop().requests.get({ query: {} })).data?.total).toBe(10)
})

test('health checks can still be opened, from the list of routes, by their route and by trace ID', async () => {
  const [trace] = await traffic({ path: '/health', count: 5 })
  await traffic({ path: '/orders', count: 1 })

  const { data: routes } = await shop().routes.get({ query: {} })
  expect(Object.fromEntries(routes!.map(({ path, healthCheck }) => [path, healthCheck]))).toEqual({
    '/health': true,
    '/orders': false,
  })
  const { id } = routes!.find(({ healthCheck }) => healthCheck)!
  const { data: detail } = await shop().routes({ route: id }).get({ query: {} })
  expect(detail).toMatchObject({ route: { healthCheck: true, count: 5 } })
  expect(detail!.slowest).toHaveLength(5)

  const found = async (query: { route?: string; q?: string }) =>
    (await shop().requests.get({ query })).data?.total
  expect(await found({ route: id })).toBe(5)
  expect(await found({ q: trace!.traceId })).toBe(1)
  expect(await found({ q: 'health' })).toBe(0)
})

test('changing the paths also changes the numbers of the past, because nothing was thrown away', async () => {
  await traffic({ path: '/health', count: 4 })
  await traffic({ path: '/internal/status', count: 6 })
  const counted = async () => (await shop().overview.get({ query: {} })).data?.stats.count
  const save = (paths: string[]) => shop()['health-checks'].put({ paths })
  expect(await counted()).toBe(6)

  await save(['/internal/*'])
  expect(await counted()).toBe(4)
  await save([])
  expect(await counted()).toBe(10)
})

test('the paths known from the start match common health checks and leave similar routes alone', async () => {
  const checks = ['/api/health', '/health', '/health/ready', '/healthz', '/Live', '/ping/']
  const real = ['/health/records', '/healthy-food', '/orders/:id/ready', '/shipping', '/streams/live']
  for (const path of [...checks, ...real]) await traffic({ path, count: 1 })
  const { data: saved } = await shop()['health-checks'].get()
  expect(await matchedBy(saved!.paths)).toEqual(checks.toSorted())
})

test('only * is special in a path, and the preview changes nothing', async () => {
  for (const path of ['/v1.0/status', '/v1x0/status', '/v1.0/status/:id']) await traffic({ path, count: 1 })
  expect(await matchedBy(['/v1.0/status'])).toEqual(['/v1.0/status'])
  expect(await matchedBy(['/v1.0/status*'])).toEqual(['/v1.0/status', '/v1.0/status/:id'])
  expect(await matchedBy(['/(.+)', '/[a-z]'])).toEqual([])
  expect((await shop().overview.get({ query: {} })).data?.stats.count).toBe(3)
})

test('saved paths are cleaned up, and a path that would leave out every request is rejected', async () => {
  const save = (paths: string[]) => shop()['health-checks'].put({ paths })
  expect((await save([' /status ', '', '/status', '*/up'])).status).toBe(204)
  expect((await shop()['health-checks'].get()).data).toEqual({ paths: ['/status', '*/up'] })
  for (const paths of [['*'], ['/'], ['/*'], ['status']]) expect((await save(paths)).status).toBe(422)
})

test('an alert for all routes ignores health checks, and an alert for the health check itself still works', async () => {
  await traffic({ path: '/orders', count: 60, durationMs: 100 })
  await traffic({ path: '/health', count: 600, durationMs: 1, failed: true })
  const { data: routes } = await shop().routes.get({ query: {} })
  const valueOf = async (routeId: string | null) => {
    const condition: AlertCondition = { metric: 'errorRate', routeId, threshold: 50, windowMinutes: 60 }
    return (await shop().alerts.preview.post(condition)).data?.current
  }
  expect(await valueOf(null)).toBe(0)
  expect(await valueOf(routes!.find(({ healthCheck }) => healthCheck)!.id)).toBe(100)
})

test('an error thrown in a health check is still listed', async () => {
  await traffic({ path: '/health', count: 1, failed: true })
  expect((await shop().errors.get({ query: {} })).data).toMatchObject([{ path: '/health', count: 1 }])
})

test('another project keeps its own paths', async () => {
  await shop()['health-checks'].put({ paths: ['/status'] })
  const { project: other } = await createTestProject(db.postgres, 'Other')
  const [saved] = await db.postgres.select().from(schema.project).where(eq(schema.project.id, other.id))
  expect(saved!.healthCheckPaths).toContain('*/health')
})
