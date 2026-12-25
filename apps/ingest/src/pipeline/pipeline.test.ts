import { expect, test } from 'bun:test'
import type { ClickHouse, TelemetryRows } from '@vitthas/clickhouse'
import type { SamplingPolicy } from '@vitthas/contracts'
import type { Span } from '@vitthas/core'
import { createLogger } from '@vitthas/runtime'
import { startPipeline } from './pipeline'

const idOf = (n: number) => n.toString(16).padStart(16, '0')
const span = (trace: string, id: number, parent: number | null, patch: Partial<Span> = {}): Span => ({
  traceId: trace.repeat(32),
  spanId: idOf(id),
  parentSpanId: parent === null ? null : idOf(parent),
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
  ...patch,
})

function setup(policy: Partial<SamplingPolicy> = {}, maxBytes = 1024 ** 3) {
  const written: TelemetryRows = { requests: [], spans: [], exceptions: [] }
  let online = true
  const insert: ClickHouse['insert'] = async (table, rows) => {
    if (!online) throw new TypeError('Cannot connect')
    for (const row of rows) written[table].push(row as never)
  }
  const errors: string[] = []
  const quiet = () => {}
  const pipeline = startPipeline({
    clickhouse: { insert },
    log: { ...createLogger('test'), info: quiet, warn: quiet, error: (message) => errors.push(message) },
    policyOf: () => ({ keepErrors: true, slowMs: 500, baselinePercent: 100, ...policy }),
    waits: { idleMs: 1, serviceWaitMs: 1, maxAgeMs: 1_000 },
    maxBytes,
  })
  const setOnline = (value: boolean) => {
    online = value
  }
  return { pipeline, written, errors, setOnline }
}
/** Long enough for a complete trace to be decided and written */
const settle = () => Bun.sleep(1_100)

test('an unusually large or deep trace does not lose other traces', async () => {
  const { pipeline, written, errors } = setup()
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
  expect(written.requests).toHaveLength(2)
  expect(written.spans).toHaveLength(SIZE + 1)
})

test('a downstream service that sends late is not counted as a new request, and is kept along with the first part', async () => {
  const { pipeline, written } = setup({ baselinePercent: 0 })
  pipeline.accept('p', [span('a', 1, null, { durationMs: 900 }), span('b', 1, null)])
  await settle()
  const late = { kind: 'server', layer: 'request', service: 'orders' } as const
  pipeline.accept('p', [span('a', 2, 1, late), span('b', 2, 1, late)])
  await pipeline.stop()

  const rows = written.requests.map((r) => [r.trace_id[0], r.service, r.is_root, r.sampled])
  expect(rows.toSorted((a, b) => (String(a) < String(b) ? -1 : 1))).toEqual([
    ['a', 'api', true, true],
    ['a', 'orders', false, true],
    ['b', 'api', true, false],
    ['b', 'orders', false, false],
  ])
  expect(written.spans).toHaveLength(2)
})

test('a job from a queue may arrive before the request that queued it, and both count as a start', async () => {
  const { pipeline, written } = setup()
  pipeline.accept('p', [span('a', 2, 1, { kind: 'consumer', layer: 'job', service: 'mailer' })])
  await settle()
  const queued = span('a', 1, 3, { kind: 'producer', layer: 'external' })
  pipeline.accept('p', [span('a', 3, 9, { kind: 'server', layer: 'request' }), queued])
  await pipeline.stop()
  expect(written.requests.map((r) => [r.service, r.is_root])).toEqual([
    ['mailer', true],
    ['api', true],
  ])
})

test('when the database stops until the backlog is full it stops accepting, and after it comes back everything accepted is there and it accepts again', async () => {
  const { pipeline, written, setOnline } = setup({}, 20_000)
  setOnline(false)
  let accepted = 0
  while (pipeline.accepting())
    pipeline.accept('p', [span('abcdef0123456789'[accepted++ % 16]!, accepted, null)])
  expect(accepted).toBeGreaterThan(10)
  await settle()
  expect([pipeline.accepting(), written.requests.length]).toEqual([false, 0])
  setOnline(true)
  await settle()
  expect([pipeline.accepting(), written.requests.length]).toEqual([true, accepted])
  await pipeline.stop()
})
