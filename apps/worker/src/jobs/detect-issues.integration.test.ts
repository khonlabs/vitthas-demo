import { afterAll, beforeAll, expect, test } from 'bun:test'
import type { Span } from '@vitthas/core'
import { schema } from '@vitthas/postgres'
import {
  createTestDatabases,
  createTestProject,
  exceptionIn,
  requestSpan,
  storeTraces,
} from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { testContext } from '../test-context'
import { detectIssues } from './detect-issues'

const MINUTE = 60_000
const NOW = Date.now()
const DEPLOYED = 90

let db: Awaited<ReturnType<typeof createTestDatabases>>

beforeAll(async () => {
  db = await createTestDatabases()
})
afterAll(() => db.drop())

type Call = {
  /** Time the orders service spends itself */
  ms: number
  gateway?: string
  orders?: string
  gatewayMs?: number
  failed?: boolean
  path?: string
}

/** A project where gateway calls orders on every request */
async function createShop() {
  const { project } = await createTestProject(db.postgres, 'Shop')

  const deploy = async (service: string, version: string, minutesAgo: number) => {
    const [row] = await db.postgres
      .insert(schema.deployment)
      .values({
        projectId: project.id,
        service,
        version,
        environment: 'production',
        source: 'reported',
        deployedAt: new Date(NOW - minutesAgo * MINUTE),
      })
      .returning({ id: schema.deployment.id })
    return row!.id
  }

  const spansOf = (
    minutesAgo: number,
    { ms, gateway = '1', orders = '1', gatewayMs = 5, failed = false, path = '/orders' }: Call,
  ): [Span, Span] => {
    const startMs = NOW - minutesAgo * MINUTE
    const attributes = { 'http.route': path }
    const root = requestSpan({
      startMs,
      failed,
      durationMs: gatewayMs + ms,
      service: 'gateway',
      serviceVersion: gateway,
      attributes,
    })
    const inner = requestSpan({
      traceId: root.traceId,
      parentSpanId: root.spanId,
      startMs: startMs + 1,
      failed,
      durationMs: ms,
      service: 'orders',
      serviceVersion: orders,
      attributes,
      exceptions: failed ? [exceptionIn('save')] : [],
    })
    return [root, inner]
  }

  return {
    deploy,
    /** `count` requests spread evenly between `from` and `to` minutes ago, with slightly varying speed */
    traffic: (count: number, from: number, to: number, options: Call) =>
      storeTraces(
        db.clickhouse,
        project.id,
        Array.from({ length: count }, (_, i) =>
          spansOf(from + ((to - from) * i) / count, { ...options, ms: options.ms * (0.9 + (i % 5) * 0.05) }),
        ),
      ),
    detect: async () => {
      await detectIssues.run(testContext(db))
      return db.postgres.query.issue.findMany({
        where: { projectId: project.id },
        with: { suspectDeployment: { columns: { service: true, version: true } } },
        orderBy: { kind: 'asc' },
      })
    },
  }
}

test('during a rolling update, requests still served by the old version count as before the deploy', async () => {
  const shop = await createShop()
  await shop.deploy('orders', '2', DEPLOYED)
  await shop.traffic(30, 150, DEPLOYED, { ms: 50 })
  // Half of the requests after the deploy still run on the old version, as fast as before
  await shop.traffic(30, DEPLOYED - 5, 5, { ms: 50 })
  await shop.traffic(30, DEPLOYED - 5, 5, { ms: 200, orders: '2' })

  const [issue, ...others] = await shop.detect()
  expect(others).toEqual([])
  expect(issue).toMatchObject({
    kind: 'latency_regression',
    service: 'orders',
    suspectDeployment: { service: 'orders', version: '2' },
  })
  expect(issue!.evidence).toContainEqual(
    expect.objectContaining({ metric: 'p95', sampleSize: { before: 30, after: 30 } }),
  )
})

test('when several services deploy together, only the one that got slower itself is blamed', async () => {
  const shop = await createShop()
  await shop.deploy('gateway', '2', DEPLOYED)
  await shop.deploy('orders', '2', DEPLOYED - 1)
  await shop.traffic(30, 150, DEPLOYED, { ms: 50 })
  await shop.traffic(30, DEPLOYED - 5, 5, { ms: 50, gatewayMs: 200, gateway: '2', orders: '2' })
  expect(await shop.detect()).toMatchObject([
    { kind: 'latency_regression', suspectDeployment: { service: 'gateway' } },
  ])
})

test('when several services deploy together, the one where the errors happen is blamed', async () => {
  const shop = await createShop()
  await shop.deploy('orders', '2', DEPLOYED)
  await shop.deploy('gateway', '2', DEPLOYED - 1)
  await shop.traffic(60, 150, DEPLOYED, { ms: 50 })
  await shop.traffic(40, DEPLOYED - 5, 5, { ms: 50, gateway: '2', orders: '2' })
  await shop.traffic(20, DEPLOYED - 5, 5, { ms: 50, gateway: '2', orders: '2', failed: true })
  const [issue, ...others] = await shop.detect()
  expect(others).toEqual([])
  expect(issue).toMatchObject({
    kind: 'error_rate_regression',
    suspectDeployment: { service: 'orders' },
    evidence: [
      { id: 'E1', type: 'deployment' },
      { id: 'E2', metric: 'error_rate', before: 0, after: 1 / 3 },
      { id: 'E3', type: 'exception', exceptionType: 'TypeError', count: 20, stack: [{ fn: 'save' }] },
    ],
  })
})

test('a health check that got slower is not an issue, and one that started to fail is', async () => {
  const shop = await createShop()
  await shop.deploy('orders', '2', DEPLOYED)
  await shop.traffic(60, 150, DEPLOYED, { ms: 50, path: '/health' })
  await shop.traffic(60, DEPLOYED - 5, 40, { ms: 200, orders: '2', path: '/health' })
  expect(await shop.detect()).toEqual([])

  await shop.traffic(60, 38, 5, { ms: 50, orders: '2', path: '/health', failed: true })
  expect(await shop.detect()).toMatchObject([
    { kind: 'error_rate_regression', suspectDeployment: { service: 'orders', version: '2' } },
  ])
})

test('too few requests to conclude anything do not become an issue', async () => {
  const shop = await createShop()
  await shop.deploy('orders', '2', DEPLOYED)
  await shop.traffic(10, 150, DEPLOYED, { ms: 50 })
  await shop.traffic(10, DEPLOYED - 5, 5, { ms: 200, orders: '2' })
  expect(await shop.detect()).toEqual([])
})

test('an issue fixed by the next deploy does not reopen, but one marked resolved while still slow does', async () => {
  const shop = await createShop()
  const deployId = await shop.deploy('orders', '2', DEPLOYED)
  await shop.traffic(30, 150, DEPLOYED, { ms: 50 })
  await shop.traffic(30, DEPLOYED - 5, 40, { ms: 200, orders: '2' })
  const [found] = await shop.detect()
  const resolve = (minutesAgo: number) =>
    db.postgres
      .update(schema.issue)
      .set({ status: 'resolved', resolvedAt: new Date(NOW - minutesAgo * MINUTE) })
      .where(eq(schema.issue.id, found!.id))

  // No new requests since it was marked as resolved. Old data does not reopen it.
  await resolve(38)
  expect(await shop.detect()).toMatchObject([{ status: 'resolved' }])

  await shop.traffic(25, 37, 25, { ms: 200, orders: '2' })
  const [reopened] = await shop.detect()
  expect(reopened).toMatchObject({ id: found!.id, status: 'open', suspectDeploymentId: deployId })
  expect(reopened!.lastSeenAt.getTime()).toBeGreaterThan(found!.lastSeenAt.getTime())

  await shop.deploy('orders', '3', 24)
  await shop.traffic(40, 23, 3, { ms: 50, orders: '3' })
  await resolve(24)
  expect(await shop.detect()).toMatchObject([{ status: 'resolved', lastSeenAt: reopened!.lastSeenAt }])
})
