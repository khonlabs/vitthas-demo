import { afterAll, beforeAll, expect, test } from 'bun:test'
import { join } from 'node:path'
import { type AssembledTrace, assembleTrace, type Span } from '@vitthas/core'
import { connectClickHouse, isInvalidData } from './client'
import { selectErrorGroups } from './error-groups'
import { migrateClickHouse } from './migrate'
import { toRows } from './rows'

/* Needs the databases from `bun run infra`. Uses its own database, so your development data is not touched. */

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
    keep ? { keep: true, reason: 'baseline' } : { keep: false, reason: null },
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

test('running migrate again does nothing', async () =>
  expect(await migrateClickHouse(db.client, MIGRATIONS, { days: 7, metricDays: 30 })).toEqual([]))

test('rows read back exactly as written', async () => {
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

test('a trace that sampling dropped is still counted, but has no spans', async () => {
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

test('service_versions remembers the versions seen', async () => {
  const rows = await db.query
    .table('service_versions')
    .final()
    .select(['service', 'service_version', 'framework', 'is_worker'])
    .execute()
  expect(rows).toEqual([
    { service: 'shop', service_version: '1.2.0', framework: 'express', is_worker: false },
  ])
})

test('writing the same batch again with the same token does not raise the numbers, not even per-minute stats', async () => {
  const again = assembleTrace([{ ...root, traceId: 'e'.repeat(32), service: 'retry' }])
  const { requests } = toRows(PROJECT, again, { keep: false, reason: null })
  const count = async (table: 'requests' | 'request_stats_1m', column: string) => {
    const query = `SELECT ${column} AS total FROM ${table} WHERE service = 'retry'`
    const result = await db.client.query({ query, format: 'JSONEachRow' })
    return (await result.json<{ total: number }>())[0]?.total
  }
  await Promise.all([1, 2].map(() => db.insert('requests', requests, { token: 'same' })))
  await db.insert('requests', requests, { token: 'same' })
  expect([await count('requests', 'count()'), await count('request_stats_1m', 'sum(requests)')]).toEqual([
    1, 1,
  ])
  await db.insert('requests', requests)
  expect(await count('requests', 'count()')).toBe(2)
})

test('text cut through an emoji does not block the whole batch, and data of the wrong type is not mistaken for a database outage', async () => {
  const cut = assembleTrace([{ ...root, traceId: 'f'.repeat(32), name: '🔥'.slice(0, 1) }])
  await db.insert('spans', toRows(PROJECT, cut, { keep: true, reason: 'baseline' }).spans)

  const { requests } = toRows(PROJECT, cut, { keep: false, reason: null })
  const wrong = [{ ...requests[0]!, duration_ms: 'very slow' as never }]
  expect(isInvalidData(await db.insert('requests', wrong).catch((error) => error))).toBe(true)
  const offline = connectClickHouse({ ...OPTIONS, url: 'http://localhost:1', database: DATABASE })
  expect(isInvalidData(await offline.insert('requests', requests).catch((error) => error))).toBe(false)
})

test('a group of errors knows its first and latest occurrence, even when traces arrive out of order', async () => {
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
