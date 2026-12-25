import { afterAll, beforeAll, expect, test } from 'bun:test'
import { toRows } from '@vitthas/clickhouse'
import { assembleTrace, keepEverything, type Span } from '@vitthas/core'
import { createProject, schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import { createTestDatabases } from '@vitthas/testing'
import { detectDeployments } from './detect-deployments'

let db: Awaited<ReturnType<typeof createTestDatabases>>
let projectId: string

const NOW = Date.UTC(2026, 11, 25, 12)

async function receive(project: string, serviceVersion: string, startMs: number) {
  const span: Span = {
    traceId: crypto.randomUUID().replaceAll('-', ''),
    spanId: 'b'.repeat(16),
    parentSpanId: null,
    name: 'GET /orders',
    kind: 'server',
    startMs,
    durationMs: 10,
    service: 'shop',
    serviceVersion,
    environment: 'production',
    framework: 'express',
    layer: 'request',
    native: 'HTTP request',
    failed: false,
    statusMessage: '',
    attributes: { 'http.request.method': 'GET', 'http.route': '/orders', 'http.response.status_code': '200' },
    exceptions: [],
  }
  const trace = assembleTrace([span])
  const { requests } = toRows(project, trace, keepEverything(trace, {} as never))
  await db.clickhouse.insert('requests', requests)
}
const run = () => detectDeployments.run({ ...db, log: createLogger('test') })

beforeAll(async () => {
  db = await createTestDatabases()
  projectId = (await createProject(db.postgres, { name: 'Shop' })).project.id
})
afterAll(() => db.drop())

test('เวอร์ชันที่เพิ่งเห็นครั้งแรกกลายเป็น deploy ตามเวลาที่ request แรกเข้ามา', async () => {
  await receive(projectId, '1.0.0', NOW)
  await receive(projectId, '1.0.0', NOW - 60_000)
  await receive(projectId, '', NOW)
  await run()
  await receive(projectId, '1.1.0', NOW + 60_000)
  await run()

  const deployments = await db.postgres.query.deployment.findMany({
    columns: { service: true, environment: true, version: true, source: true, deployedAt: true },
    orderBy: { deployedAt: 'asc' },
  })
  const common = { service: 'shop', environment: 'production', source: 'detected' as const }
  expect(deployments).toEqual([
    { ...common, version: '1.0.0', deployedAt: new Date(NOW - 60_000) },
    { ...common, version: '1.1.0', deployedAt: new Date(NOW + 60_000) },
  ])
})

test('ไม่ทับข้อมูลที่ CI แจ้งมาก่อน และไม่สะดุดกับ telemetry ของโปรเจกต์ที่ลบไปแล้ว', async () => {
  await db.postgres.insert(schema.deployment).values({
    projectId,
    service: 'shop',
    environment: 'production',
    version: '1.2.0',
    source: 'reported',
    message: 'แก้ query',
    deployedAt: new Date(NOW),
  })
  await receive(projectId, '1.2.0', NOW + 120_000)
  await receive(crypto.randomUUID(), '9.9.9', NOW)
  await run()

  const versions = await db.postgres.query.deployment.findMany({ columns: { version: true, message: true } })
  expect(versions).toHaveLength(3)
  expect(versions).toContainEqual({ version: '1.2.0', message: 'แก้ query' })
})
