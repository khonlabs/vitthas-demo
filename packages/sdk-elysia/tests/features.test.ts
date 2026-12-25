import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, type TracedApp } from '@vitthas/testing/traced-app'

const APP = `${import.meta.dir}/features-app.ts`
const post = (body: unknown, type = 'application/json'): RequestInit => ({
  method: 'POST',
  body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { 'content-type': type },
})

const APPS = (['bun', 'node'] as const).flatMap((runtime) =>
  ['default', 'precompile', 'dynamic'].map((setting) => [runtime, setting] as const),
)

describe.each(APPS)('Elysia app on %s, %s', (runtime, setting) => {
  // With `aot: false` Elysia answers 500 to a body that it cannot read, and does not say that the body was wrong
  const unreadableStatus = setting === 'dynamic' ? 500 : 400
  const readingBody = setting === 'dynamic' ? 'read request' : 'parse body'
  let app: TracedApp
  beforeAll(async () => {
    app = await launchTracedApp(APP, { runtime, env: { SETTING: setting } })
  })
  afterAll(() => app[Symbol.asyncDispose]())

  /** Steps after the answer arrive later than the request */
  async function stepOf(path: string, name: string, init?: RequestInit) {
    const { spans } = await app.request(path, init)
    const { traceId } = spans[0]!
    const step = await app.collector.waitFor((all) => {
      const found = all.find((span) => span.traceId === traceId && span.name === name)
      return found && [found]
    })
    return step[0]!
  }
  const childrenOf = (id: string) => app.collector.spans.filter((span) => span.parentId === id)

  test.concurrent(
    'a streamed answer is one step until its last part, with the work for each part inside',
    async () => {
      const stream = await stepOf('/feed', 'stream response')
      expect(stream).toMatchObject({ layer: 'handler', native: 'streamed response', failed: false })
      expect(childrenOf(stream.id).map((span) => span.name)).toEqual(['orders.next'])
    },
  )

  test.concurrent('a stream that breaks halfway has the error, although the answer was a 200', async () => {
    const stream = await stepOf('/feed/broken', 'stream response')
    expect(stream.failed).toBe(true)
    const [query] = childrenOf(stream.id)
    expect(query!.exceptions[0]).toMatchObject({ 'exception.message': 'The database went away' })
  })

  test.concurrent('a hook after the answer shows too', async () => {
    const audit = await stepOf('/tenant', 'audit')
    expect(audit).toMatchObject({ layer: 'middleware', native: 'onAfterResponse hook' })
  })

  test.concurrent(
    'a hook without a name is called after its macro, its plugin and what it adds',
    async () => {
      const { spans, outline, status } = await app.request('/role')
      expect(status).toBe(403)
      expect(outline).toContain('  middleware derive user, plan')
      expect(outline).toContain('  guard role')
      expect(outline.join()).not.toContain('handler')
      const derive = spans.find((span) => span.name.startsWith('derive'))!
      expect(derive.attributes['fw.module']).toBe('auth')
    },
  )

  test.concurrent(
    'a body that does not match names the field of the schema, never what the caller sent',
    async () => {
      const invalid = async (path: string, body: unknown) => {
        const { status, spans } = await app.request(path, post(body))
        const check = spans.find((span) => span.name === 'validate body')!
        expect(status).toBe(422)
        expect(spans.some((span) => span.failed)).toBe(false)
        expect(Bun.inspect(spans)).not.toContain('secret')
        return [check.native, check.attributes['fw.invalid']]
      }
      expect(await invalid('/basket', { items: [{ price: 1 }, { price: 'secret' }] })).toEqual([
        't.Object schema',
        'body.items.*.price: Expected number',
      ])
      expect(await invalid('/basket', { items: [], notes: { secret: 'secret' } })).toEqual([
        't.Object schema',
        'body.notes.*: Expected number',
      ])
      const [library, field] = await invalid('/order', { email: 'secret', code: '1' })
      expect(library).toBe('zod schema')
      expect(field).toStartWith('body.email: ')
    },
  )

  test.concurrent('queries of a schema go under the step that checks it', async () => {
    const { spans } = await app.request('/order', post({ email: 'a@example.com', code: '1' }))
    const check = spans.find((span) => span.name === 'validate body')!
    expect(spans.find((span) => span.name === 'orders.next')!.parentId).toBe(check.id)
  })

  test.concurrent(
    'an answer that breaks its own schema is an error of the app, although Elysia answers 422',
    async () => {
      const { status, spans } = await app.request('/typo')
      expect(status).toBe(422)
      const check = spans.find((span) => span.name === 'validate response')!
      expect(check.failed).toBe(true)
      expect(check.attributes['fw.invalid']).toBe('response.total: Expected number')
      expect(check.exceptions[0]!['exception.message']).toBe(
        'The answer does not match its schema at response.total: Expected number',
      )
      expect(spans.find((span) => span.kind === 'server')!.failed).toBe(true)
      expect(Bun.inspect(spans)).not.toContain('free')
    },
  )

  test.concurrent(
    'what goes wrong between the functions of the app has a step that says what it was',
    async () => {
      const unreadable = await app.request('/basket', post('{"items":'))
      expect(unreadable.status).toBe(unreadableStatus)
      expect(unreadable.outline).toContain(`  pipe ${readingBody}`)
      expect(unreadable.spans.some((span) => span.failed)).toBe(setting === 'dynamic')

      const endless = await app.request('/loop')
      expect(endless.status).toBe(500)
      expect(endless.outline).toContain('  pipe serialize response')
      expect(endless.spans.flatMap((span) => span.exceptions)).toHaveLength(1)
    },
  )

  test.concurrent('a parser that refuses the body is a wrong request, not an error of the app', async () => {
    const { status, spans } = await app.request('/import', post('a b', 'text/csv'))
    expect(status).toBe(unreadableStatus)
    expect(spans.find((span) => span.name === 'readCsv')).toMatchObject({
      layer: 'pipe',
      failed: setting === 'dynamic',
    })
  })

  test.concurrent('an Error that the handler returns counts like one that it throws', async () => {
    const { status, spans } = await app.request('/returned')
    expect(status).toBe(500)
    const handler = spans.find((span) => span.layer === 'handler')!
    expect(handler.exceptions[0]!['exception.message']).toBe('Returned, not thrown')
  })

  test.concurrent(
    'what the caller got decides whether an error is one of the app, not the error itself',
    async () => {
      const missing = await app.request('/order/missing')
      expect(missing.status).toBe(404)
      expect(missing.spans.some((span) => span.failed || span.exceptions.length > 0)).toBe(false)
      const refused = missing.spans.find((span) => span.layer === 'handler')!
      expect(refused.attributes['error.type']).toBe('OrderMissing')

      const unpaid = await app.request('/order/unpaid')
      expect(unpaid.status).toBe(502)
      const handler = unpaid.spans.find((span) => span.layer === 'handler')!
      expect(handler.exceptions[0]).toMatchObject({ 'exception.message': 'No such account' })
    },
  )

  test.concurrent('a request that the app sends to itself is inside the step that sent it', async () => {
    const { body, spans } = await app.request('/self')
    expect(body).toBe('none')
    const sender = spans.find((span) => span.name === 'GET /self' && span.layer === 'handler')!
    const inner = spans.find((span) => span.parentId === sender.id)!
    expect(inner).toMatchObject({ layer: 'request', kind: 'server', name: 'GET /tenant' })
  })

  test.concurrent(
    'a job of the cron plugin is a trace of its own, even when a request starts it',
    async () => {
      const { spans } = await app.request('/cleanup')
      expect(spans.map((span) => span.name)).not.toContain('cleanup')
      const [job] = await app.collector.waitFor((all) => {
        const jobs = all.filter((span) => span.name === 'cleanup')
        return jobs.length > 0 ? jobs : undefined
      })
      expect(job).toMatchObject({ layer: 'job', native: 'cron' })
      expect(childrenOf(job!.id).map((span) => span.name)).toEqual(['orders.next'])
    },
  )

  test.concurrent('every message of a WebSocket is a trace of its own', async () => {
    const socket = new WebSocket(`${app.url.replace('http', 'ws')}/chat`)
    const answer = Promise.withResolvers<string>()
    socket.addEventListener('message', ({ data }) => answer.resolve(String(data)))
    socket.addEventListener('open', () => {
      socket.send('hello')
      socket.send('bad')
    })
    expect(await answer.promise).toBe('order')
    const messages = await app.collector.waitFor((all) => {
      const jobs = all.filter((span) => span.name === 'WS /chat message')
      return jobs.length === 2 ? jobs : undefined
    })
    socket.close()
    expect(new Set(messages.map((span) => span.traceId)).size).toBe(2)
    expect(messages.every((span) => span.layer === 'job')).toBe(true)
    const failed = messages.find((span) => span.failed)!
    expect(failed.exceptions[0]!['exception.message']).toBe('Cannot read this message')
    expect(app.collector.spans.find((span) => span.name === 'WS /chat')).toMatchObject({
      layer: 'handler',
      native: 'WebSocket upgrade',
    })
  })
})

test.each(APPS)('an app on %s, %s answers the same with and without the SDK', async (runtime, setting) => {
  const requests: [path: string, init?: RequestInit][] = [
    ['/tenant', { headers: { 'x-tenant': 'acme' } }],
    ['/tenant', { method: 'HEAD' }],
    ['/feed'],
    ['/feed/broken'],
    ['/role'],
    ['/typo'],
    ['/loop'],
    ['/returned'],
    ['/order/missing'],
    ['/order/unpaid'],
    ['/session', { headers: { cookie: 'session=forged.signature' } }],
    ['/basket', post({ items: [{ price: 1 }] })],
    ['/basket', post({ items: 'none' })],
    ['/basket', post('{"items":')],
    ['/order', post({ email: 'no', code: '1' })],
    ['/import', post('a b', 'text/csv')],
    ['/self'],
    ['/missing'],
  ]
  const answersOf = async (env: Record<string, string>) => {
    await using app = await launchTracedApp(APP, { runtime, env: { SETTING: setting, ...env } })
    const answers = requests.map(async ([path, init]) => {
      const answer = await fetch(app.url + path, init)
      const headers = [...answer.headers].filter(([name]) => name !== 'date')
      return { path, status: answer.status, headers, body: await answer.text() }
    })
    // The app stops at the end of this function, so wait here
    return await Promise.all(answers)
  }
  const [traced, untouched] = await Promise.all([
    answersOf({}),
    answersOf({ OTEL_EXPORTER_OTLP_HEADERS: '' }),
  ])
  expect(traced).toEqual(untouched)
  expect(traced[0]).toMatchObject({ status: 200, body: 'acme' })
})
