import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import { schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import {
  createTestDatabases,
  createTestProject,
  exceptionIn,
  requestSpan,
  storeTrace,
  TEST_SECRET,
} from '@vitthas/testing'
import { type App, createApp } from './app'
import { createAuth } from './auth'
import { createIngestEndpoint } from './context'

const MINUTE = 60_000
const NOW = Date.now()

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App
let cookie = ''
let projectId: string

const api = () => treaty(app, { headers: { cookie }, parseDate: false }).api
const shop = () => api().projects({ project: 'shop' })

type Failure = { minutesAgo: number; message?: string; project?: string }

/** ลูกค้าเรียก `gateway` ซึ่งเรียก `orders` ต่อ แล้ว `orders` ล้มเหลวใน `fn` */
function fail(fn: string, { minutesAgo, message, project = projectId }: Failure) {
  const startMs = NOW - minutesAgo * MINUTE - 100
  const gateway = requestSpan({ service: 'gateway', startMs, durationMs: 100, failed: true })
  return storeTrace(db.clickhouse, project, [
    gateway,
    requestSpan({
      traceId: gateway.traceId,
      parentSpanId: gateway.spanId,
      service: 'orders',
      framework: 'nestjs',
      startMs: startMs + 20,
      durationMs: 80,
      failed: true,
      exceptions: [exceptionIn(fn, message)],
    }),
  ])
}
const succeed = (minutesAgo: number, durationMs: number, project = projectId) =>
  storeTrace(db.clickhouse, project, [
    requestSpan({ service: 'gateway', startMs: NOW - minutesAgo * MINUTE, durationMs }),
  ])

/** สิ่งที่ worker บันทึกให้ */
const saveIssue = (fingerprint: string, more: Partial<typeof schema.issue.$inferInsert> = {}) =>
  db.postgres.insert(schema.issue).values({
    projectId,
    kind: 'error',
    fingerprint,
    title: 'TypeError',
    service: 'orders',
    evidence: [],
    firstSeenAt: new Date(NOW),
    lastSeenAt: new Date(NOW),
    ...more,
  })

beforeAll(async () => {
  db = await createTestDatabases()
  const auth = createAuth(db.postgres, { secret: TEST_SECRET })
  app = createApp({
    ...db,
    auth,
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
        organization: 'Dev',
      }),
    }),
  )
  cookie = signedUp.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
  projectId = (await createTestProject(db.postgres, 'Shop')).project.id
})
afterAll(() => db.drop())

describe('ข้อผิดพลาด', () => {
  let coupon: string
  let stock: string

  beforeAll(async () => {
    await fail('applyCoupon', { minutesAgo: 30 * 60, message: 'coupon 1 expired' })
    await fail('applyCoupon', { minutesAgo: 90, message: 'coupon 2 expired' })
    const latest = await fail('applyCoupon', { minutesAgo: 5, message: 'coupon 3 expired' })
    const other = await fail('reserveStock', { minutesAgo: 60 })
    coupon = latest.exceptions[0]!.fingerprint
    stock = other.exceptions[0]!.fingerprint
  })

  test('ข้อผิดพลาดใหม่เห็นได้ทันทีโดยไม่ต้องรอ worker และนับเฉพาะ 24 ชั่วโมงล่าสุด', async () => {
    const { data } = await shop().errors.get({ query: {} })
    expect(data?.map((group) => [group.fingerprint, group.count, group.status])).toEqual([
      [coupon, 2, 'open'],
      [stock, 1, 'open'],
    ])
    expect(data?.[0]).toMatchObject({
      message: 'coupon 3 expired',
      service: 'orders',
      firstSeen: NOW - 30 * 60 * MINUTE,
      lastSeen: NOW - 5 * MINUTE,
      suspectDeploy: null,
    })
    expect(data?.[0]?.trend).toHaveLength(24)
    expect(data?.[0]?.trend.slice(-2)).toEqual([1, 1])
    expect((await shop().errors.get({ query: { service: 'gateway' } })).data).toEqual([])
  })

  test('เปิดดูได้ว่าทำไมจึงเป็นกลุ่มเดียวกัน และคำขอไหนเจอบ้าง', async () => {
    const { data } = await shop().errors({ fingerprint: coupon }).get()
    expect(data).toMatchObject({
      group: { fingerprint: coupon, count: 2 },
      stack: [{ fn: 'applyCoupon', file: 'src/orders.ts' }],
      rawMessages: ['coupon 3 expired', 'coupon 2 expired', 'coupon 1 expired'],
      grouping: { type: 'TypeError', message: 'coupon <num> expired', place: ['applyCoupon @ orders'] },
    })
    // แสดงจุดที่คำขอเข้าระบบ ไม่ใช่บริการที่เกิดเหตุ
    expect(data?.traces.map((trace) => trace.service)).toEqual(['gateway', 'gateway', 'gateway'])
    expect(data?.buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(2)
    expect((await shop().errors({ fingerprint: 'nope' }).get()).status).toBe(404)
  })

  test('แก้แล้วจำว่าใครปิดเมื่อไร และเปิดกลับได้', async () => {
    const error = shop().errors({ fingerprint: coupon })
    // worker ยังไม่ผ่านมา จึงยังไม่มีที่เก็บสถานะ
    const early = await error.patch({ status: 'resolved' })
    expect([early.status, early.error?.value]).toMatchObject([409, { detail: expect.any(String) }])

    await saveIssue(coupon)
    expect((await error.patch({ status: 'resolved' })).status).toBe(204)
    const find = () => db.postgres.query.issue.findFirst({ where: { fingerprint: coupon } })
    const owner = await db.postgres.query.user.findFirst()
    expect(await find()).toMatchObject({
      status: 'resolved',
      resolvedBy: owner!.id,
      resolvedAt: expect.any(Date),
    })
    expect((await error.get()).data?.group.status).toBe('resolved')

    await error.patch({ status: 'open' })
    expect(await find()).toMatchObject({ status: 'open', resolvedBy: null, resolvedAt: null })
  })

  test('บอก deploy ที่น่าสงสัยพร้อมเวอร์ชันก่อนหน้า', async () => {
    const common = { projectId, service: 'orders', environment: 'production', source: 'detected' as const }
    const [, suspect] = await db.postgres
      .insert(schema.deployment)
      .values([
        { ...common, version: '1.0.0', deployedAt: new Date(NOW - 600 * MINUTE) },
        { ...common, version: '1.1.0', deployedAt: new Date(NOW - 70 * MINUTE) },
      ])
      .returning()
    await saveIssue(stock, { suspectDeploymentId: suspect!.id, reopenedAt: new Date(NOW - 60 * MINUTE) })
    const { data } = await shop().errors({ fingerprint: stock }).get()
    expect(data?.group).toMatchObject({
      reopenedAt: NOW - 60 * MINUTE,
      suspectDeploy: { version: '1.1.0', previousVersion: '1.0.0' },
    })
  })
})

describe('route', () => {
  test('แต่ละ route นับทุกครั้งที่ถูกเรียก และแนวโน้มเว้นช่วงที่ไม่มีคำขอ', async () => {
    await succeed(5, 300)
    const { data } = await shop().routes.get({ query: { range: '6h' } })
    const [gateway, orders] = ['gateway', 'orders'].map(
      (service) => data!.find((r) => r.service === service)!,
    )
    expect(data).toHaveLength(2)
    expect(gateway).toMatchObject({ method: 'GET', path: '/orders', framework: 'express', count: 4 })
    expect(orders).toMatchObject({ framework: 'nestjs', count: 3, errorRate: 1, layers: { request: 80 } })
    expect(gateway!.trend).toHaveLength(36)
    expect(gateway!.trend).toContain(null)
    expect(Math.max(...gateway!.trend.map(Number))).toBe(300)
    expect((await shop().routes.get({ query: { service: 'orders' } })).data).toHaveLength(1)

    const detail = await shop()
      .routes({ route: gateway!.id })
      .get({ query: { range: '6h' } })
    expect(detail.data?.route).toEqual(gateway!)
    expect(detail.data?.slowest.map((trace) => trace.duration)).toEqual([300, 100, 100, 100])
    expect(detail.data?.failed.map((trace) => trace.ts)).toEqual(
      [5, 60, 90].map((minutesAgo) => NOW - minutesAgo * MINUTE - 100),
    )
  })

  test('route ที่เงียบไปในช่วงที่เลือกยังเปิดได้ ส่วน route ที่ไม่เคยมีได้ 404', async () => {
    const quiet = await storeTrace(db.clickhouse, projectId, [
      requestSpan({ startMs: NOW - 20 * 60 * MINUTE, attributes: { 'http.route': '/reports' } }),
    ])
    const { id } = quiet.requests[0]!.route
    const { data } = await shop()
      .routes({ route: id })
      .get({ query: { range: '1h' } })
    expect(data).toMatchObject({ route: { path: '/reports', count: 0 }, slowest: [], failed: [] })
    expect((await shop().routes({ route: 'nope' }).get({ query: {} })).status).toBe(404)
  })
})

test('สรุปของแต่ละโปรเจกต์ใช้ตัวเลขชุดเดียวกับหน้าภาพรวมและหน้าข้อผิดพลาด', async () => {
  const other = (await createTestProject(db.postgres, 'Quiet')).project
  await succeed(5, 40, other.id)
  // telemetry ของโปรเจกต์ที่ลบไปแล้ว
  await fail('list', { minutesAgo: 5, project: crypto.randomUUID() })
  const { fingerprint } = (await db.postgres.query.issue.findFirst({ where: { title: 'TypeError' } }))!
  await shop().errors({ fingerprint }).patch({ status: 'ignored' })

  const { data } = await api()
    .organizations({ organization: other.organizationId })
    .summaries.get({ query: { range: '6h' } })
  const [overview, errors] = await Promise.all([
    shop().overview.get({ query: { range: '6h' } }),
    shop().errors.get({ query: {} }),
  ])
  expect(data?.map((summary) => summary.slug).sort()).toEqual(['quiet', 'shop'])
  const summary = data!.find(({ slug }) => slug === 'shop')!
  expect(summary.stats).toEqual(overview.data!.stats)
  expect(summary.trend).toHaveLength(36)
  expect(summary.openErrors).toBe(1)
  expect(errors.data?.filter((group) => group.status === 'open')).toHaveLength(1)
  expect(data!.find(({ slug }) => slug === 'quiet')).toMatchObject({ openErrors: 0, stats: { count: 1 } })
})
