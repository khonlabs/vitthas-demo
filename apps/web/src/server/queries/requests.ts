import { type ClickHouse, count, epochMs, instant, quantile, rawAs } from '@vitthas/clickhouse'
import type {
  Bucket,
  LayerTimes,
  Points,
  RequestFilter,
  RequestsPage,
  RequestsQuery,
  Stats,
  TraceSummary,
} from '@vitthas/contracts'
import { slotOf, type TimeBuckets, type Window } from './window'

const PAGE_SIZE = 25
/** มากกว่านี้ browser วาดช้าลงโดยที่ตามองไม่เห็นความต่าง */
const MAX_POINTS = 20_000

type Selection = RequestFilter & { service?: string }

/** บริการที่ทำแต่งานเบื้องหลัง */
async function isWorker({ query }: ClickHouse, projectId: string, service: string) {
  const [row] = await query
    .table('service_versions')
    .select([rawAs<boolean, 'only_jobs'>('min(is_worker)', 'only_jobs')])
    .where('project_id', 'eq', projectId)
    .where('service', 'eq', service)
    .execute()
  return row?.only_jobs ?? false
}

/**
 * คำขอที่ตรงกับตัวกรอง กราฟ ตัวเลขสรุป และรายการเริ่มจากที่นี่ทั้งหมดจึงเป็นชุดเดียวกันเสมอ
 *
 * ปกตินับตรงจุดที่คำขอเข้าระบบ ถ้าระบุบริการหรือ route จะนับทุกครั้งที่ตัวนั้นถูกเรียก รวมที่บริการอื่นเรียกต่อมา
 * งานเบื้องหลังใช้เวลานานตามปกติและจะบังอาการช้าของ HTTP จึงเห็นเมื่อเจาะจงเลือกเท่านั้น
 */
export async function selectRequests(
  clickhouse: ClickHouse,
  projectId: string,
  { service, route, status, q }: Selection,
  { from, to }: Window,
) {
  const jobs = !!route || (!!service && (await isWorker(clickhouse, projectId, service)))
  return () => {
    let rows = clickhouse.query
      .table('requests')
      .where('project_id', 'eq', projectId)
      .where('start_time', 'gte', instant(from))
      .where('start_time', 'lt', instant(to))
    if (!service && !route) rows = rows.where('is_root', 'eq', true)
    if (service) rows = rows.where('service', 'eq', service)
    if (!jobs) rows = rows.where('method', 'neq', 'JOB')
    if (route) rows = rows.where('route_id', 'eq', route)
    if (status === 'error') rows = rows.where('failed', 'eq', true)
    if (status === '4xx') rows = rows.where('status_code', 'gte', 400).where('status_code', 'lt', 500)
    if (status === 'ok') rows = rows.where('failed', 'eq', false).where('status_code', 'lt', 400)
    if (q)
      rows = rows.where((is) =>
        is.or([
          is.fn('startsWith', 'trace_id', is.value(q.toLowerCase())),
          is.fn(
            'greater',
            is.fn(
              'positionCaseInsensitiveUTF8',
              is.fn('concat', 'method', is.value(' '), 'route'),
              is.value(q),
            ),
            0,
          ),
        ]),
      )
    return rows
  }
}
export type Rows = Awaited<ReturnType<typeof selectRequests>>

export const STATS = [
  count('total'),
  count('failures', 'failed'),
  quantile(0.5, 'duration_ms', 'p50'),
  quantile(0.95, 'duration_ms', 'p95'),
] as const

type StatsRow = { total: number; failures: number; p50: number; p95: number }

export const toStats = (row: StatsRow | undefined): Stats =>
  row?.total
    ? { count: row.total, p50: row.p50, p95: row.p95, errorRate: row.failures / row.total }
    : { count: 0, p50: 0, p95: 0, errorRate: 0 }

export async function statsOf(rows: Rows) {
  const [row] = await rows()
    .select([...STATS])
    .execute()
  return toStats(row)
}

/** ช่วงที่ไม่มีคำขอต้องมีแท่งด้วย ไม่อย่างนั้นกราฟจะลากเส้นข้ามช่วงที่ระบบเงียบไป */
export async function bucketsOf(rows: Rows, window: TimeBuckets): Promise<Bucket[]> {
  const found = await rows()
    .select([rawAs<number, 'slot'>(slotOf('start_time', window), 'slot'), ...STATS])
    .groupBy('slot')
    .execute()
  const bySlot = new Map(found.map((row) => [row.slot, row]))
  return Array.from({ length: window.buckets }, (_, slot) => {
    const row = bySlot.get(slot)
    return {
      ts: window.from + slot * window.bucketMs,
      count: row?.total ?? 0,
      errors: row?.failures ?? 0,
      p50: row?.p50 ?? null,
      p95: row?.p95 ?? null,
    }
  })
}

/** เวลาเฉลี่ยต่อคำขอของแต่ละชั้น จากผลรวมของทุกคำขอ */
export const averageLayers = (sums: Record<string, number>, requests: number): LayerTimes =>
  Object.fromEntries(Object.entries(sums).map(([layer, sum]) => [layer, sum / requests]))

/** คำขอเยอะเกินกว่าจะวาดครบให้สุ่มเก็บ แต่คำขอที่ล้มเหลวและช้าที่สุดต้องอยู่ครบเพราะเป็นสิ่งที่มาหา */
export async function pointsOf(rows: Rows): Promise<Points> {
  const [size] = await rows()
    .select([count('total'), quantile(0.99, 'duration_ms', 'p99')])
    .execute()
  const total = size?.total ?? 0
  let selected = rows()
  if (total > MAX_POINTS)
    selected = selected.where((is) =>
      is.or([
        is.fn('equals', 'failed', is.value(true)),
        is.fn('greaterOrEquals', 'duration_ms', is.value(size!.p99)),
        is.fn(
          'equals',
          is.fn('modulo', is.fn('cityHash64', 'trace_id'), is.value(Math.ceil(total / MAX_POINTS))),
          0,
        ),
      ]),
    )
  const found = await selected
    .select(['trace_id', epochMs('start_time', 'ts'), 'duration_ms', 'route_id', 'failed'])
    .orderBy('start_time')
    .limit(MAX_POINTS * 2)
    .execute()
  const routes = [...new Set(found.map((row) => row.route_id))]
  const indexOf = new Map(routes.map((id, index) => [id, index]))
  return {
    total,
    routes,
    id: found.map((row) => row.trace_id),
    ts: found.map((row) => row.ts),
    duration: found.map((row) => Math.round(row.duration_ms * 10) / 10),
    route: found.map((row) => indexOf.get(row.route_id)!),
    failed: found.map((row) => row.failed),
  }
}

/** คอลัมน์ที่พอสำหรับสร้าง TraceSummary */
export const SUMMARY = [
  'trace_id',
  epochMs('start_time', 'ts'),
  'duration_ms',
  'service',
  'service_version',
  'route_id',
  'method',
  'route',
  'status_code',
  'failed',
  'layers',
  'fingerprint',
  'sampled',
] as const

type SummaryRow = {
  trace_id: string
  ts: number
  duration_ms: number
  service: string
  service_version: string
  route_id: string
  method: string
  route: string
  status_code: number
  failed: boolean
  layers: Record<string, number>
  fingerprint: string
  sampled: boolean
}

export const toSummary = (row: SummaryRow): TraceSummary => ({
  id: row.trace_id,
  ts: row.ts,
  duration: row.duration_ms,
  service: row.service,
  version: row.service_version,
  routeId: row.route_id,
  method: row.method,
  path: row.route,
  status: row.status_code || null,
  failed: row.failed,
  layers: row.layers as LayerTimes,
  fingerprint: row.fingerprint || null,
  sampled: row.sampled,
})

type Slice = { sort: RequestsQuery['sort']; limit: number; offset?: number }

export async function summariesOf(rows: Rows, { sort, limit, offset = 0 }: Slice): Promise<TraceSummary[]> {
  const found = await rows()
    .select([...SUMMARY])
    .orderBy(sort === 'slow' ? 'duration_ms' : 'start_time', 'DESC')
    .limit(limit)
    .offset(offset)
    .execute()
  return found.map(toSummary)
}

export async function pageOf(
  rows: Rows,
  { page: requested, sort, min, max }: RequestsQuery,
): Promise<RequestsPage> {
  const matching = () => {
    let selected = rows()
    if (min !== undefined) selected = selected.where('duration_ms', 'gte', min)
    if (max !== undefined) selected = selected.where('duration_ms', 'lte', max)
    return selected
  }
  const [size] = await matching()
    .select([count('total')])
    .execute()
  const total = size?.total ?? 0
  // คำขอหมดอายุระหว่างที่เปิดค้างไว้ได้ จึงพากลับมาหน้าสุดท้ายที่ยังมีอยู่
  const page = Math.min(requested, Math.max(1, Math.ceil(total / PAGE_SIZE)))
  const items = await summariesOf(matching, { sort, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
  return { total, page, pageSize: PAGE_SIZE, items }
}
