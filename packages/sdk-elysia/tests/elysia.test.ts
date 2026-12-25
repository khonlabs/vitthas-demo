import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, type TracedApp } from '@vitthas/testing/traced-app'

const HOOKS = ['  middleware requestId', '  middleware onRequest hook']

const post = (body: unknown, headers = {}): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...headers },
})
const signedIn = { authorization: 'Bearer ok' }

describe.each(['bun', 'node'] as const)('Elysia app on %s', (runtime) => {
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

  test.concurrent('one request shows every layer in the order it passed them', async () => {
    const { body, outline, spans } = await app.request('/orders/7/pay', post({ amount: 1 }, signedIn))
    expect(JSON.parse(body)).toEqual({ id: 7, paid: true })
    // Reading the body in under 1 ms is not sent, so it may or may not appear depending on timing
    expect(outline.filter((line) => line !== '  pipe parse body')).toEqual([
      'request POST /orders/:id/pay',
      ...HOOKS,
      '  middleware locale',
      '  pipe validate body, params',
      '  guard checkSession',
      '  guard requireMember',
      '  handler POST /orders/:id/pay',
      '    provider OrderService.pay',
      `      external GET 127.0.0.1:${bank.port}/charges/:id`,
      '  middleware addTiming',
    ])
    const natives = new Map(spans.map((span) => [span.name, span.native]))
    expect(natives.get('checkSession')).toBe('resolve')
    expect(natives.get('requireMember')).toBe('beforeHandle')
    expect(natives.get('locale')).toBe('derive')
    expect(spans.find((span) => span.layer === 'handler')!.native).toBe('route handler')
  })

  test.concurrent('a method that ends at once and calls nothing does not clutter the UI', async () => {
    const { outline } = await app.request('/orders/7')
    expect(outline).toContain('    provider OrderService.find')
    expect(outline.join()).not.toContain('OrderService.label')
  })

  test.concurrent('the request span has the route, status and framework', async () => {
    const { spans } = await app.request('/orders/7?token=secret')
    const request = spans.find((span) => span.kind === 'server')!
    expect(request.resource['fw.name']).toBe('elysia')
    expect(request.native).toBe('HTTP request')
    expect(request.attributes).toMatchObject({
      'http.request.method': 'GET',
      'http.route': '/orders/:id',
      'http.response.status_code': '200',
      'url.path': '/orders/7',
    })
    expect(JSON.stringify(request.attributes)).not.toContain('secret')
  })

  test.concurrent('a failed schema points at the validation step and is not an app error', async () => {
    const { status, spans, outline } = await app.request('/orders/x')
    expect(status).toBe(422)
    expect(outline.at(-2)).toBe('  pipe validate params')
    const validation = spans.find((span) => span.layer === 'pipe')!
    expect(validation.attributes['error.type']).toBe('VALIDATION')
    expect(spans.some((span) => span.failed || span.exceptions.length)).toBe(false)
  })

  test.concurrent('a guard that rejects is the last step, without a handler', async () => {
    const [resolved, hooked] = await Promise.all([
      app.request('/orders/7/pay', post({ amount: 1 })),
      app.request('/admin'),
    ])
    expect(resolved.status).toBe(401)
    expect(resolved.outline.at(-1)).toBe('  guard checkSession')
    expect(hooked.status).toBe(403)
    expect(hooked.outline.join()).toContain('guard onlyAdmin')
    expect(hooked.outline.join()).not.toContain('handler')
  })

  test.concurrent(
    'a handler behind a guard always shows, even when it ends at once or a hook replaced the context',
    async () => {
      const { outline } = await app.request('/reports/daily')
      expect(outline).toContain('  guard loadUser')
      expect(outline).toContain('  handler GET /reports/daily')
    },
  )

  test.concurrent(
    'an unexpected error is recorded once in the layer where it happened, with the app stack',
    async () => {
      const { status, spans } = await app.request('/orders/500')
      expect(status).toBe(500)
      const recorded = spans.filter((span) => span.exceptions.length > 0)
      expect(recorded.map((span) => span.name)).toEqual(['OrderService.find'])
      expect(recorded[0]!.exceptions[0]).toMatchObject({
        'exception.type': 'Error',
        'exception.message': 'The database did not answer',
      })
      expect(recorded[0]!.exceptions[0]!['exception.stacktrace']).toContain('find')
      expect(spans.filter((span) => span.failed).map((span) => span.layer)).toContainValues([
        'provider',
        'handler',
        'request',
      ])
    },
  )

  test.concurrent('an error with a 4xx status is a normal answer of the app', async () => {
    const { status, spans } = await app.request('/orders/404')
    expect(status).toBe(404)
    expect(spans.some((span) => span.failed || span.exceptions.length)).toBe(false)
    expect(spans.find((span) => span.layer === 'handler')!.attributes['error.type']).toBe('OrderMissing')
  })

  test.concurrent('an error in onRequest is recorded even though Elysia answers 200', async () => {
    const { spans } = await app.request('/broken-hook')
    expect(spans.flatMap((span) => span.exceptions).map((e) => e['exception.message'])).toEqual([
      'hook failed',
    ])
  })

  test.concurrent('a streamed answer arrives whole, also when a hook sets headers', async () => {
    const { body, status } = await app.request('/export')
    expect(status).toBe(200)
    expect(body).toBe('first,second')
  })

  test.concurrent('a streamed answer that breaks halfway does not stop the app', async () => {
    const { body } = await app.request('/export/broken')
    expect(body).toBe('first,')
    expect((await app.request('/hello')).status).toBe(200)
  })

  test.concurrent('routes with a constant answer and routes that do not exist are counted too', async () => {
    const [found, missing] = await Promise.all([app.request('/hello'), app.request('/nope')])
    expect(found.outline).toContain('  handler GET /hello')
    expect(missing.spans.find((span) => span.kind === 'server')!.attributes).toMatchObject({
      'http.response.status_code': '404',
      'url.path': '/nope',
    })
  })
})

test.each(['bun', 'node'] as const)(
  'without an API key, an app on %s answers as if the SDK was not there',
  async (runtime) => {
    await using app = await launchTracedApp(`${import.meta.dir}/app.ts`, {
      runtime,
      env: { OTEL_EXPORTER_OTLP_HEADERS: '' },
    })
    const answer = async (path: string) => (await fetch(app.url + path)).text()
    expect(await answer('/export')).toBe('first,second')
    expect(await answer('/export/broken')).toBe('first,')
    expect(await answer('/hello')).toBe('Hello')
    expect(app.collector.spans).toEqual([])
  },
)
