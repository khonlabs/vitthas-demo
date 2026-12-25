import { type ClickHouse, toRows } from '@vitthas/clickhouse'
import { assembleTrace, type RawException, type Span } from '@vitthas/core'

const hex = (length: number) => crypto.randomUUID().replaceAll('-', '').slice(0, length)

/** คำขอ HTTP ที่สำเร็จหนึ่งครั้ง เทสต์ระบุเฉพาะส่วนที่กำลังพิสูจน์ */
export const requestSpan = ({ attributes, ...overrides }: Partial<Span> = {}): Span => ({
  traceId: hex(32),
  spanId: hex(16),
  parentSpanId: null,
  name: 'GET /orders',
  kind: 'server',
  startMs: Date.now() - 60_000,
  durationMs: 10,
  service: 'shop',
  serviceVersion: '1.0.0',
  environment: 'production',
  framework: 'express',
  layer: 'request',
  native: 'HTTP request',
  failed: false,
  statusMessage: '',
  attributes: {
    'http.request.method': 'GET',
    'http.route': '/orders',
    'http.response.status_code': overrides.failed ? '500' : '200',
    ...attributes,
  },
  exceptions: [],
  ...overrides,
})

/** exception ที่เกิดในฟังก์ชัน `fn` ของแอป */
export const exceptionIn = (fn: string, message = 'boom', type = 'TypeError'): RawException => ({
  type,
  message,
  stacktrace: `${type}: ${message}\n    at ${fn} (/srv/src/orders.ts:3:1)`,
})

type TraceSpans = [Span, ...Span[]]

/** เก็บหลาย trace ในครั้งเดียวด้วยขั้นตอนเดียวกับ `ingest` */
export async function storeTraces(
  clickhouse: ClickHouse,
  projectId: string,
  traces: TraceSpans[],
  { sampled = true } = {},
) {
  const assembled = traces.map((spans) => assembleTrace(spans))
  const rows = assembled.map((trace) =>
    toRows(projectId, trace, sampled ? { keep: true, reason: 'baseline' } : { keep: false, reason: null }),
  )
  await clickhouse.insert(
    'requests',
    rows.flatMap((row) => row.requests),
  )
  await clickhouse.insert(
    'spans',
    rows.flatMap((row) => row.spans),
  )
  await clickhouse.insert(
    'exceptions',
    rows.flatMap((row) => row.exceptions),
  )
  return assembled
}

export async function storeTrace(
  clickhouse: ClickHouse,
  projectId: string,
  spans: TraceSpans,
  options?: { sampled?: boolean },
) {
  const [trace] = await storeTraces(clickhouse, projectId, [spans], options)
  return trace!
}
