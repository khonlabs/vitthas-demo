import { afterAll, beforeAll, expect, test } from 'bun:test'
import { join } from 'node:path'
import { type AssembledTrace, assembleTrace, keepEverything, type Span } from '@vitthas/core'
import { connectClickHouse } from './client'
import { selectErrorGroups } from './error-groups'
import { migrateClickHouse } from './migrate'
import { toRows } from './rows'

/* ต้องมีฐานข้อมูลจาก `bun run infra` ใช้ database แยก จึงไม่แตะข้อมูลที่กำลังพัฒนาอยู่ */

const OPTIONS = { url: 'http://localhost:8123', username: 'vitthas', password: 'vitthas' }
const DATABASE = `test_${crypto.randomUUID().replaceAll('-', '')}`
const PROJECT = '0197b1a0-0000-7000-8000-000000000001'
const MIGRATIONS = join(import.meta.dir, '../migrations')

const admin = connectClickHouse({ ...OPTIONS, database: 'default' })
const db = connectClickHouse({ ...OPTIONS, database: DATABASE })

const root: Span = {
  traceId: 'a'.repeat(32),
  spanId: 'b'.repeat(16),
  parentSpanId: null,
  name: 'GET /orders',
  kind: 'server',
  startMs: Date.now() - 60_000 + 0.25,
  durationMs: 100,
  service: 'shop',
  serviceVersion: '1.2.0',
  environment: 'default',
  framework: 'express',
  layer: 'request',
  native: 'HTTP request',
  failed: true,
  statusMessage: '',
  attributes: { 'http.request.method': 'GET', 'http.route': '/orders', 'http.response.status_code': '500' },
  exceptions: [
    { type: 'Error', message: "it's 'quoted'", stacktrace: 'Error\n    at list (/srv/src/orders.ts:3:1)' },
  ],
}

const insert = async (trace: AssembledTrace, keep = true) => {
  const rows = toRows(
    PROJECT,
    trace,
    keep ? keepEverything(trace, {} as never) : { keep: false, reason: null },
  )
  await db.insert('requests', rows.requests)
  await db.insert('spans', rows.spans)
  await db.insert('exceptions', rows.exceptions)
}

beforeAll(async () => {
  await admin.client.command({ query: `CREATE DATABASE ${DATABASE}` })
  await migrateClickHouse(db.client, MIGRATIONS, { days: 30, metricDays: 90 })
  await insert(
    assembleTrace([
      root,
      {
        ...root,
        spanId: 'c'.repeat(16),
        parentSpanId: root.spanId,
        kind: 'client',
        layer: 'db',
        durationMs: 40,
        exceptions: [],
      },
    ]),
  )
  await insert(
    assembleTrace([
      {
        ...root,
        traceId: 'd'.repeat(32),
        durationMs: 300,
        failed: false,
        attributes: { ...root.attributes, 'http.response.status_code': '200' },
        exceptions: [],
      },
    ]),
    false,
  )
})

afterAll(async () => {
  await admin.client.command({ query: `DROP DATABASE IF EXISTS ${DATABASE}` })
  await Promise.all([admin.close(), db.close()])
})

test('migrate ซ้ำแล้วไม่ทำอะไรเพิ่ม', async () =>
  expect(await migrateClickHouse(db.client, MIGRATIONS, { days: 7, metricDays: 30 })).toEqual([]))

test('แถวที่เขียนอ่านกลับมาได้ตรงเดิม', async () => {
  const [request] = await db.query
    .table('requests')
    .select(['trace_id', 'duration_ms', 'layers', 'sampled', 'failed', 'status_code'])
    .where('project_id', 'eq', PROJECT)
    .where('trace_id', 'eq', root.traceId)
    .execute()
  expect(request).toEqual({
    trace_id: root.traceId,
    duration_ms: 100,
    layers: { request: 60, db: 40 },
    sampled: true,
    failed: true,
    status_code: 500,
  })
  const [exception] = await db.query.table('exceptions').select(['message', 'stack']).execute()
  expect(exception).toEqual({
    message: "it's 'quoted'",
    stack: [{ fn: 'list', file: 'src/orders.ts', line: 3, inApp: true }],
  })
})

test('trace ที่ sampling ไม่เก็บยังถูกนับ แต่ไม่มี span', async () => {
  const spans = await db.query.table('spans').select(['trace_id', 'start_time']).execute()
  expect(new Set(spans.map((s) => s.trace_id))).toEqual(new Set([root.traceId]))
  expect(spans[0]?.start_time).toEndWith('250')
  const [stats] = await db.client
    .query({
      query: `SELECT sum(requests) AS requests, sum(failures) AS failures,
                     quantilesTDigestMerge(0.5, 0.95, 0.99)(duration)[3] AS p99, sumMap(layers) AS layers
              FROM request_stats_1m`,
      format: 'JSONEachRow',
    })
    .then((r) => r.json<Record<string, unknown>>())
  expect(stats).toEqual({ requests: 2, failures: 1, p99: 300, layers: { request: 360, db: 40 } })
})

test('service_versions จำเวอร์ชันที่เคยเห็น', async () => {
  const rows = await db.query
    .table('service_versions')
    .final()
    .select(['service', 'service_version', 'framework', 'is_worker'])
    .execute()
  expect(rows).toEqual([
    { service: 'shop', service_version: '1.2.0', framework: 'express', is_worker: false },
  ])
})

test('กลุ่มข้อผิดพลาดจำครั้งแรกและครั้งล่าสุดได้ถูก แม้ trace มาถึงสลับลำดับ', async () => {
  const at = (startMs: number, serviceVersion: string, traceId: string) =>
    insert(assembleTrace([{ ...root, startMs, serviceVersion, traceId, service: 'late' }]))
  const start = root.startMs - 3_600_000
  await at(start + 2000, '1.1.0', '2'.repeat(32))
  await at(start, '1.0.0', '1'.repeat(32))
  await at(start + 1000, '1.0.0', '3'.repeat(32))

  const groups = await selectErrorGroups(db.query).execute()
  expect(groups).toHaveLength(2)
  expect(groups.find((group) => group.latest_occurrence.service === 'late')).toMatchObject({
    project_id: PROJECT,
    first_seen: Math.floor(start + 100),
    last_seen: Math.floor(start + 2100),
    first_occurrence: { environment: 'default', service_version: '1.0.0' },
    latest_occurrence: { trace_id: '2'.repeat(32), service_version: '1.1.0', type: 'Error', method: 'GET' },
  })
})
