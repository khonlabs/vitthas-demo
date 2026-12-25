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
  test('the time of every layer adds up to the time of the request', () => {
    const { requests } = assembleTrace([
      request('root', null, { startMs: 0, durationMs: 100 }),
      span('handler', 'root', { layer: 'handler', startMs: 10, durationMs: 80 }),
      span('db', 'handler', { layer: 'db', startMs: 20, durationMs: 50 }),
    ])
    expect(requests).toHaveLength(1)
    expect(requests[0]?.layers).toEqual({ request: 20, handler: 30, db: 50 })
  })

  test('work after the answer does not count as time that the caller waited', () => {
    const { requests, spans } = assembleTrace([
      request('root', null, { startMs: 0, durationMs: 100 }),
      span('handler', 'root', { layer: 'handler', startMs: 10, durationMs: 80 }),
      span('stream', 'root', { layer: 'handler', startMs: 95, durationMs: 60_000 }),
      span('query of the stream', 'stream', { layer: 'db', startMs: 5000, durationMs: 40 }),
      span('hook after the answer', 'root', { layer: 'middleware', startMs: 101, durationMs: 30 }),
    ])
    expect(requests[0]?.layers).toEqual({ request: 15, handler: 85, db: 0, middleware: 0 })
    expect(spans.find((s) => s.spanId === 'stream')?.selfMs).toBe(59_960)
  })

  test('a request gets its framework from other spans of the same service, not of another service', () => {
    const { requests } = assembleTrace([
      request('gateway', null, { service: 'gateway', framework: '' }),
      span('middleware', 'gateway', { service: 'gateway', framework: 'express' }),
      request('orders', 'middleware', { service: 'orders', framework: '' }),
    ])
    expect(requests.map((r) => r.entry.framework)).toEqual(['express', ''])
  })

  test('queries that run at the same time are not subtracted twice from the self time of the parent', () => {
    const { spans } = assembleTrace([
      request('root', null, { startMs: 0, durationMs: 100 }),
      span('a', 'root', { layer: 'db', startMs: 10, durationMs: 40 }),
      span('b', 'root', { layer: 'db', startMs: 20, durationMs: 40 }),
    ])
    expect(spans.find((s) => s.spanId === 'root')?.selfMs).toBe(50)
  })

  test('a trace across services gives one request per service, even when clocks differ', () => {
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

  test('a job that a request put in a queue counts on its own, and its time and failure do not reach the request', () => {
    const declined = { type: 'Error', message: 'Card declined', stacktrace: '' }
    const { requests } = assembleTrace([
      request('checkout', null, { startMs: 0, durationMs: 20 }),
      span('add', 'checkout', { kind: 'producer', layer: 'external', startMs: 5, durationMs: 5 }),
      span('charge', 'add', {
        kind: 'consumer',
        layer: 'job',
        startMs: 30,
        durationMs: 100,
        failed: true,
        exceptions: [declined],
      }),
    ])
    const [checkout, charge] = requests
    expect(checkout).toMatchObject({ isRoot: true, failed: false, layers: { request: 15, external: 5 } })
    expect(charge).toMatchObject({ isRoot: true, failed: true, layers: { job: 100 } })
    expect(charge?.fingerprint).toBeString()
  })

  test('a message that the sender waits for is part of the request, like a call to another service', () => {
    const { requests } = assembleTrace([
      request('checkout', null, { startMs: 0, durationMs: 100 }),
      span('send', 'checkout', { kind: 'client', layer: 'external', startMs: 10, durationMs: 80 }),
      span('stock.reserve', 'send', { kind: 'server', layer: 'job', startMs: 20, durationMs: 60 }),
    ])
    expect(requests[0]?.layers).toEqual({ request: 20, external: 20, job: 60 })
    expect(requests[1]).toMatchObject({ isRoot: false, route: { method: 'JOB', path: 'stock.reserve' } })
  })

  test('one exception passing through several layers counts once, at the innermost layer', () => {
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

  test('when the innermost layer is a library, the stack comes from an outer layer with app code', () => {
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

  test('a request that handles an exception and answers successfully is not a failure', () => {
    const { requests, exceptions } = assembleTrace([
      request('root', null),
      span('cache', 'root', { exceptions: [{ type: 'Error', message: 'cache miss', stacktrace: '' }] }),
    ])
    expect(exceptions).toHaveLength(1)
    expect(requests[0]).toMatchObject({ failed: false, fingerprint: null })
  })

  describe('an exception behind a 4xx answer', () => {
    const missing = { type: 'OrderMissing', message: 'No order 7', stacktrace: '' }
    const answered = (status: string, patch: Partial<Span> = {}) =>
      request('root', null, {
        attributes: { 'http.request.method': 'GET', 'http.response.status_code': status },
        ...patch,
      })
    const find = span('orders.find', 'root', { failed: true, exceptions: [missing] })

    test('is not an error, because the app told the caller what is wrong', () => {
      const { exceptions, requests } = assembleTrace([answered('404'), find])
      expect(exceptions).toBeEmpty()
      expect(requests[0]).toMatchObject({ statusCode: 404, failed: false })
    })

    test('is an error as long as the request around it has not arrived, because its status is unknown', () => {
      expect(assembleTrace([find]).exceptions).toHaveLength(1)
    })

    test('is an error when the app marked that request as failed', () => {
      expect(assembleTrace([answered('422', { failed: true }), find]).exceptions).toHaveLength(1)
    })

    test('is an error of the service that answers 500 because of it', () => {
      const { exceptions } = assembleTrace([
        answered('500', { service: 'shop' }),
        span('GET', 'root', { service: 'shop', kind: 'client', exceptions: [missing] }),
        request('orders', 'GET', {
          attributes: { 'http.request.method': 'GET', 'http.response.status_code': '404' },
          exceptions: [missing],
        }),
      ])
      expect(exceptions.map((exception) => exception.span.service)).toEqual(['shop'])
    })
  })

  test('HTTP 5xx is a failure even when the span has no error status', () => {
    const attributes = { 'http.request.method': 'GET', 'http.response.status_code': '503' }
    expect(assembleTrace([request('root', null, { attributes })]).requests[0]?.failed).toBe(true)
  })

  test('a span sent twice counts once, and a span whose parent has not arrived does not disappear', () => {
    const { spans, requests } = assembleTrace([
      request('root', null),
      request('root', null),
      span('late', 'missing'),
    ])
    expect(spans.map((s) => s.spanId).sort()).toEqual(['late', 'root'])
    expect(requests).toHaveLength(1)
  })

  test('work from a queue is a JOB, and connecting to the database at startup is not a request', () => {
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
