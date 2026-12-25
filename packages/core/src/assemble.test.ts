import { describe, expect, test } from 'bun:test'
import { assembleTrace } from './assemble'
import type { Span } from './span'

const span = (spanId: string, parentSpanId: string | null, patch: Partial<Span> = {}): Span => ({
  traceId: 't1',
  spanId,
  parentSpanId,
  name: spanId,
  kind: 'internal',
  startMs: 1000,
  durationMs: 10,
  service: 'api',
  serviceVersion: '1.0.0',
  environment: 'default',
  framework: 'express',
  layer: 'provider',
  native: '',
  failed: false,
  statusMessage: '',
  attributes: {},
  exceptions: [],
  ...patch,
})

const request = (spanId: string, parentSpanId: string | null, patch: Partial<Span> = {}) =>
  span(spanId, parentSpanId, {
    kind: 'server',
    layer: 'request',
    attributes: { 'http.request.method': 'GET', 'http.route': '/orders', 'http.response.status_code': '200' },
    ...patch,
  })

describe('assembleTrace', () => {
  test('เวลาของแต่ละชั้นรวมกันเท่ากับเวลาของคำขอ', () => {
    const { requests } = assembleTrace([
      request('root', null, { startMs: 0, durationMs: 100 }),
      span('handler', 'root', { layer: 'handler', startMs: 10, durationMs: 80 }),
      span('db', 'handler', { layer: 'db', startMs: 20, durationMs: 50 }),
    ])
    expect(requests).toHaveLength(1)
    expect(requests[0]?.layers).toEqual({ request: 20, handler: 30, db: 50 })
  })

  test('คำขอได้ชื่อเฟรมเวิร์กจาก span อื่นของบริการเดียวกัน ไม่ใช่ของบริการอื่น', () => {
    const { requests } = assembleTrace([
      request('gateway', null, { service: 'gateway', framework: '' }),
      span('middleware', 'gateway', { service: 'gateway', framework: 'express' }),
      request('orders', 'middleware', { service: 'orders', framework: '' }),
    ])
    expect(requests.map((r) => r.entry.framework)).toEqual(['express', ''])
  })

  test('query ที่ทำพร้อมกันไม่ถูกหักซ้ำจาก self time ของแม่', () => {
    const { spans } = assembleTrace([
      request('root', null, { startMs: 0, durationMs: 100 }),
      span('a', 'root', { layer: 'db', startMs: 10, durationMs: 40 }),
      span('b', 'root', { layer: 'db', startMs: 20, durationMs: 40 }),
    ])
    expect(spans.find((s) => s.spanId === 'root')?.selfMs).toBe(50)
  })

  test('trace ข้ามบริการได้คำขอหนึ่งรายการต่อบริการ แม้นาฬิกาไม่ตรงกัน', () => {
    const { requests } = assembleTrace([
      request('gateway', null, { service: 'gateway', startMs: 0, durationMs: 100 }),
      span('call', 'gateway', {
        service: 'gateway',
        kind: 'client',
        layer: 'external',
        startMs: 10,
        durationMs: 80,
      }),
      request('orders', 'call', { service: 'orders', startMs: 90_000, durationMs: 60 }),
    ])
    const [gateway, orders] = requests
    expect(gateway).toMatchObject({ isRoot: true, layers: { request: 80, external: 20 } })
    expect(gateway?.serviceLayers).toEqual({ request: 20, external: 20 })
    expect(orders).toMatchObject({ isRoot: false, layers: { request: 60 } })
  })

  test('exception ตัวเดียวที่ลอยผ่านหลายชั้นนับครั้งเดียวที่ชั้นในสุด', () => {
    const boom = { type: 'TypeError', message: 'x is undefined', stacktrace: '' }
    const { exceptions, requests } = assembleTrace([
      request('root', null, { failed: true, exceptions: [boom] }),
      span('handler', 'root', { layer: 'handler', exceptions: [boom] }),
      span('provider', 'handler', { exceptions: [boom] }),
    ])
    expect(exceptions).toHaveLength(1)
    expect(exceptions[0]?.span.spanId).toBe('provider')
    expect(exceptions[0]?.route?.path).toBe('/orders')
    expect(requests[0]?.fingerprint).toBe(exceptions[0]!.fingerprint)
  })

  test('ชั้นในสุดที่เป็น library ใช้ stack จากชั้นนอกที่มีโค้ดของแอป', () => {
    const duplicate = { type: '23505', message: 'duplicate key value' }
    const stacktrace = '23505: duplicate key value\n    at createOrder (/app/src/orders.ts:12:9)'
    const { exceptions } = assembleTrace([
      request('root', null, { failed: true }),
      span('service', 'root', { exceptions: [{ ...duplicate, stacktrace }] }),
      span('insert', 'service', { layer: 'db', exceptions: [{ ...duplicate, stacktrace: '' }] }),
    ])
    expect(exceptions).toHaveLength(1)
    expect(exceptions[0]!.span.spanId).toBe('insert')
    expect(exceptions[0]!.stack).toMatchObject([{ fn: 'createOrder', inApp: true }])
  })

  test('คำขอที่จัดการ exception แล้วตอบสำเร็จไม่ถือว่าล้มเหลว', () => {
    const { requests, exceptions } = assembleTrace([
      request('root', null),
      span('cache', 'root', { exceptions: [{ type: 'Error', message: 'cache miss', stacktrace: '' }] }),
    ])
    expect(exceptions).toHaveLength(1)
    expect(requests[0]).toMatchObject({ failed: false, fingerprint: null })
  })

  test('HTTP 5xx คือล้มเหลวแม้ span ไม่ได้ตั้งสถานะไว้', () => {
    const attributes = { 'http.request.method': 'GET', 'http.response.status_code': '503' }
    expect(assembleTrace([request('root', null, { attributes })]).requests[0]?.failed).toBe(true)
  })

  test('span ที่ส่งซ้ำนับครั้งเดียว และ span ที่แม่ยังมาไม่ถึงไม่หายไป', () => {
    const { spans, requests } = assembleTrace([
      request('root', null),
      request('root', null),
      span('late', 'missing'),
    ])
    expect(spans.map((s) => s.spanId).sort()).toEqual(['late', 'root'])
    expect(requests).toHaveLength(1)
  })

  test('งานจากคิวเป็น JOB และการเชื่อมต่อฐานข้อมูลตอนเริ่มแอปไม่ใช่คำขอ', () => {
    const { requests } = assembleTrace([
      span('job', null, {
        kind: 'consumer',
        layer: 'job',
        attributes: { 'messaging.destination.name': 'send-receipt' },
      }),
      span('connect', null, { kind: 'client', layer: 'db' }),
    ])
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ statusCode: null, route: { method: 'JOB', path: 'send-receipt' } })
  })
})
