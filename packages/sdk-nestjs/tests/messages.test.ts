import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import {
  type CollectedSpan,
  freePort,
  launchTracedApp,
  outline,
  type TracedApp,
} from '@vitthas/testing/traced-app'
import { always } from './by-chance'

const failures = (spans: CollectedSpan[]) =>
  spans.filter((span) => span.failed).map((span) => `${span.layer} ${span.name}`)
const errors = (spans: CollectedSpan[]) =>
  spans.flatMap((span) => span.exceptions.map((e) => `${span.name}: ${e['exception.message']}`))
const jobOf = (spans: CollectedSpan[]) => spans.find((span) => span.layer === 'job')!

describe.each(['bun', 'node'] as const)('NestJS app with more than HTTP routes, on %s', (runtime) => {
  let app: TracedApp
  beforeAll(async () => {
    app = await launchTracedApp(`${import.meta.dir}/messages-app.ts`, {
      runtime,
      env: { STOCK_PORT: await freePort() },
    })
  })
  afterAll(() => app[Symbol.asyncDispose]())

  const query = (query: string) =>
    app.request('/graphql', {
      method: 'POST',
      body: JSON.stringify({ query }),
      headers: { 'content-type': 'application/json' },
    })

  /** Sends one WebSocket message and gives the answer and the trace of that message */
  async function ask(items: number) {
    const socket = new WebSocket(app.url.replace('http', 'ws'))
    const answer = Promise.withResolvers<string>()
    socket.addEventListener('open', () => socket.send(JSON.stringify({ event: 'ask', data: items })))
    socket.addEventListener('message', ({ data }) => answer.resolve(String(data)))
    const seen = new Set(app.collector.spans.map((span) => span.traceId))
    const answered = await answer.promise
    socket.close()
    const spans = await app.collector.waitFor((spans) => {
      const job = spans.find((span) => span.name === 'WS ask' && !seen.has(span.traceId))
      return spans.filter((span) => span.traceId === job?.traceId)
    })
    return { answered: JSON.parse(answered), spans, outline: outline(spans) }
  }

  test.concurrent('a GraphQL request says which operation it was and shows every resolver', async () => {
    const { body, outline, spans } = await query('query Shelf { products { id left } }')
    expect(JSON.parse(body).data.products).toEqual([
      { id: 1, left: 1 },
      { id: 2, left: 2 },
    ])
    expect(outline.filter((line) => /^ *(request query|handler|guard) /.test(line))).toEqual([
      'request query Shelf',
      '  handler ProductResolver.products',
      '    guard SignedInGuard',
      '  handler ProductResolver.left',
      '  handler ProductResolver.left',
    ])
    expect(spans.find((span) => span.kind === 'server')!.attributes).toMatchObject({
      'graphql.operation.type': 'query',
      'graphql.operation.name': 'Shelf',
    })
  })

  test.concurrent(
    'a GraphQL request fails when a resolver does, even though the answer has status 200',
    async () => {
      const { status, spans } = await query('{ featured { left } }')
      expect(status).toBe(200)
      expect(failures(spans)).toContain('request query featured')
      expect(errors(spans)).toEqual(['StockService.reserve: The warehouse did not answer'])
    },
  )

  test.concurrent(
    'a message to another service continues the trace there, with its guards and handler',
    async () => {
      const { body, outline, spans } = await app.request('/checkout/reserve')
      expect(JSON.parse(body)).toEqual({ reserved: 2 })
      expect(always(outline)).toEqual([
        'request GET /checkout/reserve',
        '  handler CheckoutController.reserve',
        '    external send stock.reserve',
        '      job stock.reserve',
        '        guard SignedInGuard',
        '        handler StockController.reserve',
        '          provider StockService.reserve',
      ])
      expect(jobOf(spans)).toMatchObject({ kind: 'server', native: '@MessagePattern' })
    },
  )

  test.concurrent(
    'answering a message with an RpcException is not a failure, but an error nobody expected is',
    async () => {
      const [tooMany, broken] = [
        await app.request('/checkout/too-many'),
        await app.request('/checkout/broken'),
      ]
      expect(jobOf(tooMany.spans).failed).toBe(false)
      expect(jobOf(broken.spans).failed).toBe(true)
      expect(errors(broken.spans)).toContain('StockService.reserve: The warehouse did not answer')
    },
  )

  test.concurrent('nobody waits for an event, so its job comes from the queue of the request', async () => {
    const { spans } = await app.request('/checkout/paid')
    const { traceId } = spans[0]!
    const [job] = await app.collector.waitFor((all) =>
      all.filter((span) => span.traceId === traceId && span.layer === 'job'),
    )
    const emit = app.collector.spans.find(
      (span) => span.traceId === traceId && span.name === 'emit order.paid',
    )!
    expect(emit.kind).toBe('producer')
    expect(job).toMatchObject({ name: 'order.paid', kind: 'consumer', parentId: emit.id })
  })

  test.concurrent(
    'a listener for an event inside the app is a step of the request that sent it',
    async () => {
      const { outline } = await app.request('/checkout/local')
      expect(outline).toContain('      provider ShippingListener.tellCustomer')
    },
  )

  test.concurrent(
    'every WebSocket message is its own trace, and only an unexpected error makes it fail',
    async () => {
      const answered = await ask(2)
      expect(answered.answered).toEqual({ event: 'answer', data: 2 })
      expect(answered.outline).toEqual([
        'job WS ask',
        '  guard SignedInGuard',
        '  handler ChatGateway.ask',
        '    provider StockService.reserve',
      ])
      expect(failures((await ask(400)).spans)).toEqual([])
      expect(failures((await ask(500)).spans)).toContain('job WS ask')
    },
  )
})
