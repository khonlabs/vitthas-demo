import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, type TracedApp } from '@vitthas/testing/traced-app'

const post = (body: unknown, headers = {}): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...headers },
})
const signedIn = { authorization: 'Bearer ok' }

describe.each(['bun', 'node'] as const)('Hono app on %s', (runtime) => {
  let bank: Bun.Server<undefined>
  let app: TracedApp

  beforeAll(async () => {
    bank = Bun.serve({ port: 0, fetch: () => Response.json({ paid: true }) })
    app = await launchTracedApp(`${import.meta.dir}/app.ts`, {
      runtime,
      env: { BANK_URL: `http://127.0.0.1:${bank.port}` },
    })
  })
  afterAll(async () => {
    await app[Symbol.asyncDispose]()
    await bank.stop(true)
  })

  const requestOf = (spans: Awaited<ReturnType<TracedApp['request']>>['spans']) =>
    spans.find((span) => span.kind === 'server')!

  test.concurrent('one request shows every function in the order it passed them', async () => {
    // Validators learn their names from the first request that they accept
    await app.request('/orders/6/pay', post({ amount: 1 }, signedIn))
    const { body, outline, spans } = await app.request('/orders/7/pay', post({ amount: 1 }, signedIn))
    expect(JSON.parse(body)).toEqual({ id: 7, paid: true })
    // Waiting less than 1 ms for the body is not sent, so it may or may not appear depending on timing
    expect(outline.filter((line) => !line.endsWith('pipe parse body'))).toEqual([
      'request POST /orders/:id/pay',
      '  middleware requestId',
      '  pipe bodyLimit',
      '  guard checkSession',
      '  middleware saveUsage',
      '  pipe validate param',
      '  pipe validate json',
      '  handler POST /orders/:id/pay',
      '    provider orders.pay',
      `      external GET 127.0.0.1:${bank.port}/charges/:id`,
      '  middleware saveUsage after next()',
    ])
    const natives = new Map(spans.map((span) => [span.name, span.native]))
    expect(natives.get('checkSession')).toBe('auth middleware')
    expect(natives.get('validate json')).toBe('validator')
    expect(spans.find((span) => span.layer === 'handler')!.native).toBe('route handler')
  })

  test.concurrent('middleware does not count the time of what is behind it', async () => {
    const { spans } = await app.request('/orders/7/pay', post({ amount: 1 }, signedIn))
    const timeOf = (name: string) => spans.find((span) => span.name === name)!.durationMs
    expect(timeOf('checkSession')).toBeGreaterThanOrEqual(1)
    expect(timeOf('saveUsage') + timeOf('saveUsage after next()')).toBeLessThan(requestOf(spans).durationMs)
  })

  test.concurrent('the request span has the route, status and framework, but no query string', async () => {
    const { spans } = await app.request('/orders/7?token=secret')
    const request = requestOf(spans)
    expect(request.resource['fw.name']).toBe('hono')
    expect(request.attributes).toMatchObject({
      'http.request.method': 'GET',
      'http.route': '/orders/:id',
      'http.response.status_code': '200',
      'url.path': '/orders/7',
    })
    expect(JSON.stringify(spans.map((span) => span.attributes))).not.toContain('secret')
  })

  test.concurrent(
    'a rejected request keeps its route and ends at the function that rejected it',
    async () => {
      const [guard, validator] = await Promise.all([
        app.request('/orders/7/pay', post({ amount: 1 })),
        app.request('/orders/x'),
      ])
      expect(guard.status).toBe(401)
      expect(guard.outline[0]).toBe('request POST /orders/:id/pay')
      expect(guard.outline.at(-1)).toBe('  guard checkSession')
      expect(validator.status).toBe(400)
      expect(validator.outline[0]).toBe('request GET /orders/:id')
      expect(validator.outline.at(-1)).toStartWith('  pipe validat')
    },
  )

  test.concurrent('an unexpected error is recorded once, where it happened', async () => {
    const { status, spans } = await app.request('/orders/500')
    expect(status).toBe(500)
    const recorded = spans.filter((span) => span.exceptions.length > 0)
    expect(recorded.map((span) => span.name)).toEqual(['orders.find'])
    expect(recorded[0]!.exceptions[0]).toMatchObject({
      'exception.type': 'Error',
      'exception.message': 'The database did not answer',
    })
    expect(spans.filter((span) => span.failed).map((span) => span.layer)).toContainValues([
      'provider',
      'handler',
      'request',
    ])
  })

  test.concurrent('an error that the app answers with 4xx is not a failure of the handler', async () => {
    const [meant, turned] = await Promise.all([app.request('/teapot'), app.request('/orders/404')])
    expect(meant.status).toBe(418)
    expect(meant.spans.some((span) => span.failed)).toBe(false)
    // The error itself does not say 404, only `onError` does
    expect(turned.status).toBe(404)
    const handler = turned.spans.find((span) => span.layer === 'handler')!
    expect(handler.failed).toBe(false)
    expect(handler.attributes['error.type']).toBe('OrderMissing')
  })

  test.concurrent('a timeout is recorded at the middleware that gave up', async () => {
    const { status, spans, outline } = await app.request('/slow')
    expect(status).toBe(504)
    expect(outline[0]).toBe('request GET /slow')
    expect(spans.filter((span) => span.exceptions.length).map((span) => span.name)).toEqual([
      'timeout after next()',
    ])
  })

  test.concurrent(
    'an app inside another keeps its route and shows the errors that it answers itself',
    async () => {
      const { status, body, spans } = await app.request('/reports/daily')
      expect([status, body]).toEqual([503, 'The report failed'])
      expect(requestOf(spans).attributes['http.route']).toBe('/reports/daily')
      const handler = spans.find((span) => span.layer === 'handler')!
      expect(handler.exceptions[0]!['exception.message']).toBe('No sales yet')
      expect(handler.attributes['fw.module']).toBe('/reports')
    },
  )

  test.concurrent.each([
    ['GET', '/', '/'],
    ['HEAD', '/', '/'],
    ['GET', '/api/v1/status', '/api/v1/status'],
    ['GET', '/auth/callback/google', '/auth/*'],
    ['GET', '/legacy/a/b', '/legacy/*'],
    ['GET', '/nope', undefined],
  ])('%s %s has the route %s', async (method, path, route) => {
    const { spans } = await app.request(path, { method })
    expect(requestOf(spans).attributes['http.route']).toBe(route!)
  })

  test.concurrent('a request that the app makes to itself is a part of the first one', async () => {
    const { body, outline } = await app.request('/twice')
    expect(body).toBe('Hello')
    expect(outline).toEqual([
      'request GET /twice',
      '  middleware requestId',
      '  handler GET /twice',
      '    middleware requestId',
      '    handler GET /',
    ])
  })

  test.concurrent('waiting for a slow caller to send the body is a step of its own', async () => {
    const body = new ReadableStream({
      async start(stream) {
        stream.enqueue(new TextEncoder().encode('half '))
        // Long enough for the app to be waiting, even while it answers the other tests
        await Bun.sleep(300)
        stream.enqueue(new TextEncoder().encode('whole'))
        stream.close()
      },
    })
    const answer = await app.request('/upload', { method: 'POST', body })
    expect(answer.body).toBe('10')
    const waited = answer.spans.find((span) => span.name === 'parse body')!
    expect(waited.native).toBe('c.req.text()')
    expect(waited.durationMs).toBeGreaterThan(10)
  })
})

/** Answers that depend on how the app treats its functions, its errors and its streams */
const REQUESTS: [path: string, init?: RequestInit][] = [
  ['/'],
  ['/orders/7'],
  ['/orders/x'],
  ['/orders/404'],
  ['/orders/500'],
  ['/orders/7/pay', post({ amount: 1 })],
  ['/orders/7/pay', post({ amount: 'one' }, signedIn)],
  ['/orders/7/pay', post({ amount: 1, note: 'x'.repeat(200) }, signedIn)],
  ['/teapot'],
  ['/slow'],
  ['/export'],
  ['/twice'],
  ['/auth/callback'],
  ['/files/a.txt'],
  ['/reports/daily'],
  ['/legacy/a'],
  ['/nope'],
  ['/', { method: 'HEAD' }],
  ['/', { method: 'DELETE' }],
]

test.each(['bun', 'node'] as const)(
  'an app on %s gives the same answers as without the SDK',
  async (runtime) => {
    const launch = (env?: Record<string, string>) =>
      launchTracedApp(`${import.meta.dir}/app.ts`, { runtime, env })
    await using without = await launch({ OTEL_EXPORTER_OTLP_HEADERS: '' })
    await using traced = await launch()
    const answersOf = ({ url }: TracedApp) =>
      Promise.all(
        REQUESTS.map(async ([path, init]) => {
          const response = await fetch(url + path, init)
          const headers = [...response.headers].filter(([name]) => name !== 'date')
          return { path, status: response.status, headers, body: await response.text() }
        }),
      )
    expect(await answersOf(traced)).toEqual(await answersOf(without))
    expect(without.collector.spans).toEqual([])
  },
)
