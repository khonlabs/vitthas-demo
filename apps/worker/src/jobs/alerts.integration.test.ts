import { afterAll, afterEach, beforeAll, beforeEach, expect, setSystemTime, test } from 'bun:test'
import type { AlertWebhook } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import {
  createTestDatabases,
  createTestProject,
  exceptionIn,
  requestSpan,
  storeTraces,
} from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import type { JobContext } from '../job'
import { testContext } from '../test-context'
import { deliverNotifications } from './deliver-notifications'
import { enabledRules, evaluateAlerts, evaluateRule } from './evaluate-alerts'
import { groupErrors } from './group-errors'

const { alertIncident, alertRule, deployment, notificationDelivery } = schema

const MINUTE = 60_000
/** The start of the minute when the test began. Times in the tests are minutes from here. */
const START = Math.floor(Date.now() / MINUTE) * MINUTE

type Received = { id: string; body: AlertWebhook }

let db: Awaited<ReturnType<typeof createTestDatabases>>
let context: JobContext
let received: Received[]
let reply: () => Response | Promise<Response>
let project: { id: string; slug: string }

const receiver = Bun.serve({
  port: 0,
  async fetch(request) {
    received.push({
      id: request.headers.get('webhook-id')!,
      body: (await request.json()) as AlertWebhook,
    })
    return reply()
  },
})
const titles = () => received.map(({ body }) => body.text.split('\n')[0])

beforeAll(async () => {
  db = await createTestDatabases()
  context = testContext(db, { publicUrl: 'https://vitthas.example.com' })
})
beforeEach(async () => {
  project = (await createTestProject(db.postgres, 'Shop')).project
  received = []
  reply = () => new Response('ok')
})
afterEach(async () => {
  setSystemTime()
  await db.postgres.delete(schema.project).where(eq(schema.project.id, project.id))
})
afterAll(async () => {
  await receiver.stop(true)
  await db.drop()
})

const at = (minute: number) => setSystemTime(START + minute * MINUTE + 30_000)

/** A rule that starts watching at minute 0 */
async function createRule(values: Partial<typeof alertRule.$inferInsert> = {}) {
  const [rule] = await db.postgres
    .insert(alertRule)
    .values({
      projectId: project.id,
      name: 'Slow checkout',
      metric: 'p95',
      threshold: 300,
      windowMinutes: 15,
      channel: 'webhook',
      target: receiver.url.href,
      watchingSince: new Date(START),
      ...values,
    })
    .returning()
  return rule!
}

/** 10 requests per minute during [from, to) */
const traffic = (from: number, to: number, durationMs: number, failed = false) =>
  storeTraces(
    db.clickhouse,
    project.id,
    Array.from({ length: (to - from) * 10 }, (_, i) => [
      requestSpan({ startMs: START + from * MINUTE + i * 6_000, durationMs, failed }),
    ]),
  )

const incidents = () => db.postgres.select().from(alertIncident).orderBy(alertIncident.startedAt)
const deliveries = () =>
  db.postgres.select().from(notificationDelivery).orderBy(notificationDelivery.createdAt)

async function evaluateAt(minute: number) {
  at(minute)
  await evaluateAlerts.run(context)
}
async function deliverAt(minute: number) {
  at(minute)
  await deliverNotifications.run(context)
}

test('going over the limit alerts once and recovering alerts once more, however often it is evaluated', async () => {
  await createRule()
  await db.postgres.insert(deployment).values(
    ['1.0.0', '1.1.0'].map((version, i) => ({
      projectId: project.id,
      service: 'shop',
      environment: 'production',
      version,
      source: 'detected' as const,
      deployedAt: new Date(START + (i ? 9 : -600) * MINUTE),
    })),
  )
  await traffic(-15, 10, 50)
  await evaluateAt(9)
  expect(await incidents()).toEqual([])

  await traffic(10, 14, 900)
  for (const minute of [13, 13, 14]) await evaluateAt(minute)
  for (const minute of [14, 14]) await deliverAt(minute)
  expect(titles()).toEqual(['Slow checkout: p95 above 300 ms'])
  expect(received[0]!.body).toMatchObject({
    event: 'firing',
    project: { slug: project.slug },
    rule: { metric: 'p95', route: null },
    incident: { start: START + 10 * MINUTE, end: null },
    deploys: [{ service: 'shop', version: '1.1.0' }],
    url: `https://vitthas.example.com/routes?project=${project.slug}&sort=p95`,
  })

  await traffic(14, 45, 50)
  for (const minute of [27, 35, 36, 44]) await evaluateAt(minute)
  for (const minute of [44, 44]) await deliverAt(minute)
  expect(titles()).toEqual(['Slow checkout: p95 above 300 ms', 'Slow checkout: back to normal'])
  const [incident, ...others] = await incidents()
  expect(others).toEqual([])
  // The last slow minute is 13, so it leaves the 15 minute window at minute 28
  expect(incident!.endedAt).toEqual(new Date(START + 28 * MINUTE))
  expect(await deliveries()).toMatchObject([
    { status: 'sent', attempts: 1 },
    { status: 'sent', attempts: 1 },
  ])
})

test('a new rule alerts about what is happening now, but not about what ended before it was created', async () => {
  await traffic(-60, -55, 900)
  await traffic(-55, 1, 50)
  await createRule({ name: 'Already over' })
  await createRule({ name: 'Happening now', threshold: 20 })
  await evaluateAt(0)
  await deliverAt(0)
  expect(titles()).toEqual(['Happening now: p95 above 20 ms'])
})

test('something that starts and ends while the worker is stopped is still reported, in one message', async () => {
  await createRule({ metric: 'errorRate', threshold: 5 })
  await traffic(0, 5, 50, true)
  await traffic(5, 60, 50)
  await evaluateAt(59)
  await deliverAt(59)
  expect(received).toHaveLength(1)
  expect(received[0]!.body).toMatchObject({
    event: 'firing',
    incident: { start: START, end: START + 19 * MINUTE, peak: 100 },
  })
  expect(received[0]!.body.text).toContain('It is back to normal now')
})

test('when requests stop for so long that the result is unknown, the incident closes without claiming it recovered', async () => {
  await createRule()
  await traffic(0, 5, 900)
  await evaluateAt(4)
  await evaluateAt(120)
  expect(await incidents()).toMatchObject([{ endedAt: null }])
  await evaluateAt(4 + 15 + 181)
  expect(await incidents()).toMatchObject([{ endedAt: expect.any(Date) }])
  expect(await deliveries()).toHaveLength(1)
})

test('a new error alert names the error, and the closing message lists only errors added after the first one', async () => {
  const fail = async (fn: string, minute: number) => {
    const startMs = START + minute * MINUTE
    await storeTraces(db.clickhouse, project.id, [
      [requestSpan({ startMs, failed: true, exceptions: [exceptionIn(fn, `${fn} failed`)] })],
    ])
    at(minute)
    await groupErrors.run(context)
  }
  await createRule({ name: 'New ones', metric: 'newError', threshold: 1 })
  await fail('checkout', 1)
  await evaluateAt(1)
  await deliverAt(1)
  expect(received[0]!.body.errors).toMatchObject([{ title: 'TypeError: checkout failed' }])

  await fail('refund', 8)
  await fail('checkout', 9)
  for (const minute of [9, 23, 28]) await evaluateAt(minute)
  await deliverAt(28)
  expect(titles()).toEqual(['New ones: 1 new error', 'New ones: 1 more new error'])
  expect(received[1]!.body.errors).toMatchObject([{ title: 'TypeError: refund failed' }])

  await fail('cancel', 60)
  for (const minute of [60, 75, 80]) await evaluateAt(minute)
  await deliverAt(80)
  expect(received).toHaveLength(3)
  expect((await incidents()).at(-1)!.endedAt).not.toBeNull()
})

test('when the receiver is down it retries with the same id and body, and sends in the order of events', async () => {
  await createRule()
  await traffic(0, 3, 900)
  await evaluateAt(2)
  reply = () => new Response('down', { status: 503 })
  await deliverAt(2)
  await deliverAt(2)
  expect(received).toHaveLength(1)
  expect(await deliveries()).toMatchObject([
    { status: 'pending', attempts: 1, lastError: 'The destination answered HTTP 503' },
  ])

  await traffic(3, 30, 50)
  await evaluateAt(25)
  // Back to normal, but the first message has not arrived yet
  await deliverAt(25)
  reply = () => new Response('ok')
  await deliverAt(26)
  await deliverAt(26)
  expect(received.map(({ body }) => body.event)).toEqual(['firing', 'firing', 'firing', 'recovered'])
  const [first, second, third] = received
  expect(second).toEqual(first!)
  expect(third).toEqual(first!)
  expect(await deliveries()).toMatchObject([
    { status: 'sent', attempts: 3, lastError: null },
    { status: 'sent', attempts: 1 },
  ])
})

test('it gives up only after the receiver has refused for hours, and keeps the reason', async () => {
  await createRule()
  await traffic(0, 3, 900)
  await evaluateAt(2)
  reply = () => new Response('gone', { status: 404 })
  const triedAt: number[] = []
  for (let minute = 2; minute < 5 * 60; minute++) {
    const before = received.length
    await deliverAt(minute)
    if (received.length > before) triedAt.push(minute)
  }
  expect(await deliveries()).toMatchObject([
    { status: 'failed', attempts: 12, lastError: 'The destination answered HTTP 404' },
  ])
  expect(triedAt.at(-1)! - triedAt[0]!).toBeGreaterThan(120)
})

test.each([
  ['turned off', { enabled: false }],
  ['given a new condition', { threshold: 2_000, watchingSince: new Date(START + 2 * MINUTE) }],
])('a rule that is %s while being evaluated does not alert on the old condition', async (_, change) => {
  const { id } = await createRule()
  await traffic(0, 3, 900)
  at(2)
  const [rule] = await enabledRules(db.postgres)
  await db.postgres.update(alertRule).set(change).where(eq(alertRule.id, id))
  await evaluateRule(context, rule!, Date.now())
  expect(await incidents()).toEqual([])
})
