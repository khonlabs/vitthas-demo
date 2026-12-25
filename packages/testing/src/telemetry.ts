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

/** เก็บ trace ด้วยขั้นตอนเดียวกับ `ingest` */
export async function storeTrace(
  clickhouse: ClickHouse,
  projectId: string,
  spans: [Span, ...Span[]],
  { sampled = true } = {},
) {
  const trace = assembleTrace(spans)
  const rows = toRows(
    projectId,
    trace,
    sampled ? { keep: true, reason: 'baseline' } : { keep: false, reason: null },
  )
  await clickhouse.insert('requests', rows.requests)
  await clickhouse.insert('spans', rows.spans)
  await clickhouse.insert('exceptions', rows.exceptions)
  return trace
}
