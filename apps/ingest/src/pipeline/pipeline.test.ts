import { expect, test } from 'bun:test'
import type { ClickHouse } from '@vitthas/clickhouse'
import { DEFAULT_SAMPLING_POLICY } from '@vitthas/contracts'
import { keepEverything, type Span } from '@vitthas/core'
import { createLogger } from '@vitthas/runtime'
import { startPipeline } from './pipeline'

const span = (trace: string, id: number, parent: number | null): Span => ({
  traceId: trace.repeat(32),
  spanId: id.toString(16).padStart(16, '0'),
  parentSpanId: parent === null ? null : parent.toString(16).padStart(16, '0'),
  name: 'GET /',
  kind: parent === null ? 'server' : 'internal',
  startMs: 0,
  durationMs: 1,
  service: 'api',
  serviceVersion: '',
  environment: 'default',
  framework: '',
  layer: parent === null ? 'request' : 'provider',
  native: '',
  failed: false,
  statusMessage: '',
  attributes: {},
  exceptions: [],
})

test('trace ที่ใหญ่หรือลึกผิดปกติไม่ทำให้ trace อื่นหาย', async () => {
  const written = { requests: 0, spans: 0, exceptions: 0 }
  const clickhouse = {
    insert: async (table: keyof typeof written, rows: unknown[]) => {
      written[table] += rows.length
    },
  } as unknown as ClickHouse
  const errors: string[] = []
  const pipeline = startPipeline({
    clickhouse,
    log: { ...createLogger('test'), error: (message) => errors.push(message) },
    decide: keepEverything,
    policyOf: () => DEFAULT_SAMPLING_POLICY,
    buffer: { idleMs: 1_000, maxAgeMs: 1_000, maxSpans: 1_000_000 },
  })
  const SIZE = 150_000
  pipeline.accept(
    'p',
    Array.from({ length: SIZE }, (_, i) => span('a', i + 1, i === 0 ? null : i)),
  )
  pipeline.accept(
    'p',
    Array.from({ length: SIZE }, (_, i) => span('b', i + 1, i === 0 ? null : 1)),
  )
  pipeline.accept('p', [span('c', 1, null)])
  await pipeline.stop()

  expect(errors).toHaveLength(1)
  expect(written).toEqual({ requests: 2, spans: SIZE + 1, exceptions: 0 })
})
