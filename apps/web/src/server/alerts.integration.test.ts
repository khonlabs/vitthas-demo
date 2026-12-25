import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import { type AlertCondition, type AlertInput, SmtpSetting } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import {
  createTestDatabases,
  createTestProject,
  requestSpan,
  storeTraces,
  TEST_SECRET,
} from '@vitthas/testing'
import { type App, createApp } from './app'
import { createAuth } from './auth'
import { createIngestEndpoint } from './context'

const MINUTE = 60_000
const THIS_MINUTE = Math.floor(Date.now() / MINUTE) * MINUTE

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App
let cookie = ''
let project: { id: string; slug: string }

const received: { text: string }[] = []
const receiver = Bun.serve({
  port: 0,
  async fetch(request) {
    received.push((await request.json()) as { text: string })
    return new Response(null, { status: new URL(request.url).pathname === '/broken' ? 500 : 204 })
  },
})

const api = () => treaty(app, { headers: { cookie }, parseDate: false }).api
const alerts = (slug = project.slug) => api().projects({ project: slug }).alerts

type Traffic = {
  from: number
  to: number
  durationMs?: number
  failed?: boolean
  perMinute?: number
  path?: string
}

/** Steady requests from `from` minutes ago until `to` minutes ago. */
function traffic({ from, to, durationMs = 50, failed = false, perMinute = 10, path = '/orders' }: Traffic) {
  const startMs = (i: number) => THIS_MINUTE - from * MINUTE + (i * MINUTE) / perMinute
  const attributes = { 'http.route': path }
  return storeTraces(
    db.clickhouse,
    project.id,
    Array.from({ length: (from - to) * perMinute }, (_, i) => [
      requestSpan({ startMs: startMs(i), durationMs, failed, attributes }),
    ]),
  )
}

const P95: AlertCondition = { metric: 'p95', routeId: null, threshold: 300, windowMinutes: 15 }
const INPUT: AlertInput = { ...P95, name: 'Too slow', channel: 'webhook', target: receiver.url.href }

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
afterAll(async () => {
  await receiver.stop(true)
  await db.drop()
})

test('trying a rule on past data gives the number and times of its alerts without creating it', async () => {
  await traffic({ from: 200, to: 120 })
  await traffic({ from: 120, to: 110, durationMs: 900 })
  await traffic({ from: 110, to: 60 })
  await traffic({ from: 60, to: 50, durationMs: 600 })
  await traffic({ from: 50, to: 0 })

  const { data } = await alerts().preview.post(P95)
  expect(data).toMatchObject({ condition: P95, firing: false })
  const [latest, first, ...others] = data!.incidents
  expect(others).toEqual([])
  expect(first!.start).toBe(THIS_MINUTE - 120 * MINUTE)
  expect(first!.peak).toBeGreaterThan(800)
  // The last slow request leaves the 15 minute window 15 minutes later
  expect(first!.end).toBe(THIS_MINUTE - 96 * MINUTE)
  expect(latest!.start).toBe(THIS_MINUTE - 60 * MINUTE)

  const higher = await alerts().preview.post({ ...P95, threshold: 700 })
  expect(higher.data!.incidents).toHaveLength(1)
  expect((await alerts().get()).data).toEqual([])
})

test('a rule for all routes counts like the overview, and a rule for one route counts only that route', async () => {
  await traffic({ from: 10, to: 0, durationMs: 100 })
  const [slow] = await traffic({ from: 10, to: 0, durationMs: 800, failed: true, path: '/reports' })
  const { id: routeId } = slow!.requests[0]!.route
  const errorRate = { ...P95, metric: 'errorRate', threshold: 5 } as const
  const current = async (condition: AlertCondition) => (await alerts().preview.post(condition)).data!.current
  expect(await current(errorRate)).toBeCloseTo(50, 0)
  expect(await current({ ...errorRate, routeId })).toBe(100)
  expect(await current({ ...P95, routeId })).toBeCloseTo(800, 0)
})

test('a period with too few requests is unknown, not normal', async () => {
  await traffic({ from: 10, to: 0, perMinute: 1, durationMs: 900 })
  const { data } = await alerts().preview.post(P95)
  expect(data).toMatchObject({ current: null, firing: false, incidents: [] })
  expect(data!.series.every(({ value }) => value === null)).toBe(true)
})

test('new errors are counted in buckets that add up to the real total', async () => {
  await db.postgres.insert(schema.issue).values(
    [30, 31, 400].map((minutesAgo) => ({
      projectId: project.id,
      kind: 'error' as const,
      fingerprint: String(minutesAgo),
      title: 'TypeError',
      service: 'shop',
      evidence: [],
      firstSeenAt: new Date(THIS_MINUTE - minutesAgo * MINUTE),
      lastSeenAt: new Date(THIS_MINUTE),
    })),
  )
  const { data } = await alerts().preview.post({ ...P95, metric: 'newError', threshold: 1 })
  expect(data!.series).toHaveLength(96)
  expect(data!.series.reduce((sum, { value }) => sum + value!, 0)).toBe(3)
  expect(data).toMatchObject({ current: 0, firing: false })
  expect(data!.incidents.map(({ peak }) => peak)).toEqual([2, 1])
})

test('a rule can be created, turned off and deleted, and turning it off ends its incident and drops unsent messages', async () => {
  expect((await alerts().post(INPUT)).status).toBe(204)
  const [rule] = (await alerts().get()).data!
  expect(rule).toMatchObject({ ...INPUT, enabled: true, firing: false, incidents: [], delivery: null })

  const [incident] = await db.postgres
    .insert(schema.alertIncident)
    .values({ ruleId: rule!.id, startedAt: new Date(THIS_MINUTE - 5 * MINUTE), peakValue: 512 })
    .returning()
  await db.postgres.insert(schema.notificationDelivery).values({
    incidentId: incident!.id,
    event: 'firing',
    notice: {} as never,
    lastError: 'The destination answered HTTP 500',
  })
  expect((await alerts().firing.get()).data).toEqual({ count: 1 })
  expect((await alerts().get()).data![0]).toMatchObject({
    firing: true,
    incidents: [{ start: THIS_MINUTE - 5 * MINUTE, end: null, peak: 512 }],
    delivery: { status: 'pending', error: 'The destination answered HTTP 500' },
  })

  // A rule of another project can't be changed through this one
  const other = (await createTestProject(db.postgres, 'Other')).project.slug
  expect((await alerts(other)({ alert: rule!.id }).patch({ enabled: false })).status).toBe(404)
  expect((await alerts(other)({ alert: rule!.id }).put(INPUT)).status).toBe(404)
  expect((await alerts(other)({ alert: rule!.id }).delete()).status).toBe(404)

  expect((await alerts()({ alert: rule!.id }).patch({ enabled: false })).status).toBe(204)
  expect((await alerts().firing.get()).data).toEqual({ count: 0 })
  expect((await alerts().get()).data![0]).toMatchObject({ enabled: false, firing: false, delivery: null })
  expect((await alerts()({ alert: rule!.id }).delete()).status).toBe(204)
  expect((await alerts().get()).data).toEqual([])
})

/** A rule that is firing while its first message hasn't been delivered yet. */
async function firingRule() {
  await alerts().post(INPUT)
  const [rule] = (await alerts().get()).data!
  const [incident] = await db.postgres
    .insert(schema.alertIncident)
    .values({ ruleId: rule!.id, startedAt: new Date(THIS_MINUTE - 5 * MINUTE), peakValue: 512 })
    .returning()
  await db.postgres.insert(schema.notificationDelivery).values({
    incidentId: incident!.id,
    event: 'firing',
    notice: {} as never,
    attempts: 8,
    nextAttemptAt: new Date(THIS_MINUTE + 30 * MINUTE),
    lastError: "Couldn't reach the destination. Check the URL and the network.",
  })
  const watchingSince = async () =>
    (await db.postgres.query.alertRule.findFirst({ where: { id: rule!.id } }))!.watchingSince
  return { id: rule!.id, watchingSince }
}

test('changing the name and destination keeps the incident open and sends the waiting message to the new place', async () => {
  const { id, watchingSince } = await firingRule()
  const before = await watchingSince()
  const changed = { ...INPUT, name: 'New name', target: 'https://example.com/fixed' }
  expect((await alerts()({ alert: id }).put(changed)).status).toBe(204)
  const [rule] = (await alerts().get()).data!
  expect(rule).toMatchObject({ ...changed, firing: true, delivery: { status: 'pending', error: null } })
  expect(rule!.delivery!.nextAttemptAt).toBeLessThanOrEqual(Date.now())
  expect(await watchingSince()).toEqual(before)
})

test('changing the limit starts watching over and ends the old incident and its messages', async () => {
  const { id, watchingSince } = await firingRule()
  const before = await watchingSince()
  expect((await alerts()({ alert: id }).put({ ...INPUT, threshold: 900 })).status).toBe(204)
  expect((await alerts().get()).data![0]).toMatchObject({ threshold: 900, firing: false, delivery: null })
  expect((await watchingSince()).getTime()).toBeGreaterThan(before.getTime())
})

test('a destination must be http or https, and an email must be valid', async () => {
  for (const target of ['ftp://example.com', 'javascript:alert(1)', 'example.com'])
    expect((await alerts().post({ ...INPUT, target })).status).toBe(422)
  expect((await alerts().post({ ...INPUT, channel: 'email', target: 'dev' })).status).toBe(422)
})

test('a test message reaches the real destination, or says why it could not be sent', async () => {
  expect((await alerts().test.post({ channel: 'webhook', target: receiver.url.href })).status).toBe(204)
  expect(received.at(-1)!.text).toStartWith('Test: ')
  const broken = await alerts().test.post({ channel: 'webhook', target: `${receiver.url.href}broken` })
  expect(broken.error).toMatchObject({ status: 422, value: { detail: 'The destination answered HTTP 500' } })
  const mail = await alerts().test.post({ channel: 'email', target: 'dev@example.com' })
  expect(mail.error?.value).toMatchObject({ detail: expect.stringContaining('email') })
})

test('only the admin sees and changes email settings, and the password is never returned or used with another server', async () => {
  const email = () => api().settings.email
  const input = {
    host: '127.0.0.1',
    port: 1,
    username: 'dev',
    password: 'secret',
    from: 'alerts@example.com',
  }
  expect((await email().get()).data).toEqual({ saved: null })
  expect((await alerts().channels.get()).data).toEqual({ email: false })
  expect((await email().put({ ...input, password: '' })).status).toBe(422)
  expect((await email().put(input)).status).toBe(204)

  const { password, ...visible } = input
  expect((await email().get()).data).toEqual({ saved: { ...visible, hasPassword: true } })
  expect((await alerts().channels.get()).data).toEqual({ email: true })
  expect((await email().put({ ...visible, port: 2, password: '' })).status).toBe(204)
  expect(await db.settings.read(SmtpSetting)).toMatchObject({ port: 2, password })
  const moved = await email().test.post({ ...visible, host: 'evil.example.com', password: '' })
  expect(moved.error?.value).toMatchObject({ detail: expect.stringContaining('password') })
  const unreachable = await email().test.post({ ...visible, password: '' })
  expect(unreachable.error?.value).toMatchObject({ detail: expect.stringContaining("Couldn't reach") })

  await db.postgres.update(schema.user).set({ isAdmin: false })
  expect((await email().get()).status).toBe(403)
  expect((await email().delete()).status).toBe(403)
  await db.postgres.update(schema.user).set({ isAdmin: true })
  expect((await email().delete()).status).toBe(204)
  expect((await email().get()).data).toEqual({ saved: null })
})
