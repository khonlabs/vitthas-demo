import { describe, expect, test } from 'bun:test'
import type { SamplingPolicy } from '@vitthas/contracts'
import { assembleTrace } from './assemble'
import { decideSampling, samplingPosition } from './sampling'
import type { Span } from './span'

const POLICY: SamplingPolicy = { keepErrors: true, slowMs: 500, baselinePercent: 0 }
const KEPT = { keep: true, reason: 'baseline' } as const
const DROPPED = { keep: false, reason: null } as const

const traceIds = Array.from({ length: 20_000 }, () => crypto.randomUUID().replaceAll('-', ''))

const request = (patch: Partial<Span> = {}): Span => ({
  traceId: traceIds[0]!,
  spanId: 'root',
  parentSpanId: null,
  name: 'GET /orders',
  kind: 'server',
  startMs: 0,
  durationMs: 100,
  service: 'gateway',
  serviceVersion: '',
  environment: 'default',
  framework: 'express',
  layer: 'request',
  native: '',
  failed: false,
  statusMessage: '',
  attributes: {},
  exceptions: [],
  ...patch,
})
const downstream = (patch: Partial<Span>) =>
  request({ spanId: 'orders', parentSpanId: 'root', service: 'orders', ...patch })

describe('decideSampling', () => {
  test('keeps a trace when any service in it fails or is slow, not only the entry point', () => {
    const decide = (...spans: [Span, ...Span[]]) => decideSampling(assembleTrace(spans), POLICY).reason
    expect(decide(request())).toBeNull()
    expect(decide(request(), downstream({ failed: true }))).toBe('error')
    expect(decide(request({ durationMs: 500 }))).toBeNull()
    expect(decide(request({ durationMs: 500.1 }))).toBe('slow')
    expect(decide(request(), downstream({ layer: 'job', kind: 'consumer', durationMs: 900 }))).toBe('slow')
  })

  test('with keeping errors turned off, failed traces are sampled like any other', () => {
    const failed = assembleTrace([request({ failed: true })])
    expect(decideSampling(failed, { ...POLICY, keepErrors: false })).toEqual(DROPPED)
    expect(decideSampling(failed, { ...POLICY, keepErrors: false, baselinePercent: 100 })).toEqual(KEPT)
  })

  test('a request that hangs until the receiver stops waiting is kept, because it is slower than every limit or the app stopped halfway', () => {
    const guard = request({ spanId: 'guard', parentSpanId: 'root', kind: 'internal', layer: 'guard' })
    expect(decideSampling(assembleTrace([guard]), POLICY)).toEqual({ keep: true, reason: 'slow' })
  })

  test('late parts follow the first part, and late errors are still kept', () => {
    const late = assembleTrace([downstream({})], { rootSeen: true })
    expect(decideSampling(late, POLICY, KEPT)).toEqual(KEPT)
    expect(decideSampling(late, POLICY, DROPPED)).toEqual(DROPPED)
    const lateFailure = assembleTrace([downstream({ failed: true })], { rootSeen: true })
    expect(decideSampling(lateFailure, POLICY, DROPPED).reason).toBe('error')
  })
})

describe('samplingPosition', () => {
  test('matches the xxHash64 of ClickHouse, which is used for previews', () =>
    expect(samplingPosition(`${'a'.repeat(31)}7`)).toBe(Number(15439885449489337519n % 10_000n) / 100))

  test('spreads evenly, and raising the percentage still keeps every trace that was kept before', () => {
    const kept = (percent: number) => traceIds.filter((id) => samplingPosition(id) < percent)
    expect(Math.abs(kept(10).length / traceIds.length - 0.1)).toBeLessThan(0.01)
    const more = new Set(kept(25))
    expect(kept(10).every((id) => more.has(id))).toBe(true)
    expect([kept(0).length, kept(100).length]).toEqual([0, traceIds.length])
  })

  test('does not depend on the digits of the trace id, so sampling stays fair after an SDK already sampled by them', () => {
    const sampledBySdk = traceIds.filter((id) => Number.parseInt(id.slice(-4), 16) < 0x4000)
    const kept = sampledBySdk.filter((id) => samplingPosition(id) < 50)
    expect(Math.abs(kept.length / sampledBySdk.length - 0.5)).toBeLessThan(0.03)
  })
})
