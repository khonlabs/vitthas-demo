import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, type TracedApp } from '@vitthas/testing/traced-app'

const CONSUMED = ['  middleware LocaleMiddleware', '  middleware requestId']
const member: RequestInit = {
  method: 'POST',
  body: '{"amount":1}',
  headers: { 'content-type': 'application/json', role: 'member' },
}
// These steps are only sent when they take 1 ms or longer, so they may or may not appear
const BY_CHANCE = /^ {2}(pipe \w+Parser|request write response)$/
const always = (outline: string[]) => outline.filter((line) => !BY_CHANCE.test(line))

describe.each([
  ['bun', 'Express'],
  ['node', 'Express'],
  ['bun', 'Fastify'],
  ['node', 'Fastify'],
] as const)('NestJS app on %s with %s', (runtime, platform) => {
  let bank: Bun.Server<undefined>
  let app: TracedApp

  beforeAll(async () => {
    bank = Bun.serve({ port: 0, fetch: () => Response.json({ paid: true }) })
    app = await launchTracedApp(`${import.meta.dir}/app.ts`, {
      runtime,
      env: { BANK_URL: `http://127.0.0.1:${bank.port}`, FASTIFY: platform === 'Fastify' ? '1' : '' },
    })
  })
  afterAll(async () => {
    await app[Symbol.asyncDispose]()
    await bank.stop(true)
  })

  test.concurrent('one request shows every layer in the order it passed them', async () => {
    const { body, outline, spans } = await app.request('/orders/7/pay', member)
    expect(JSON.parse(body)).toEqual({ data: { id: 7, paid: true } })
    expect(always(outline)).toEqual([
      'request POST /orders/:id/pay',
      '  guard verifySignature',
      ...CONSUMED,
      '  guard RolesGuard',
      '  middleware TimingInterceptor',
      '    middleware EnvelopeInterceptor',
      '      pipe ParseIntPipe param id',
      '      handler OrdersController.pay',
      '        provider OrdersService.pay',
      '          provider BankClient.charge',
      `            external GET 127.0.0.1:${bank.port}/charges/:id`,
    ])
    const natives = new Map(spans.map((span) => [span.name, span.native]))
    expect(natives.get('RolesGuard')).toBe('guard')
    expect(natives.get('EnvelopeInterceptor')).toBe('interceptor')
    expect(natives.get('OrdersController.pay')).toBe('controller method')
    expect(natives.get('BankClient.charge')).toBe('@Injectable provider')
    expect(spans.find((span) => span.kind === 'server')!.resource['fw.name']).toBe('nestjs')
  })

  test.concurrent('a guard that rejects is the last step and is not an app error', async () => {
    const { status, outline, spans } = await app.request('/orders/7/pay', { method: 'POST' })
    expect(status).toBe(403)
    expect(always(outline).at(-1)).toBe('  guard RolesGuard')
    expect(spans.some((span) => span.failed || span.exceptions.length)).toBe(false)
  })

  test.concurrent('invalid input points at the pipe and says which part of the input it was', async () => {
    const { status, outline, spans } = await app.request('/orders/x')
    expect(status).toBe(400)
    expect(always(outline).at(-1)).toBe('    pipe ParseIntPipe param id')
    expect(spans.find((span) => span.layer === 'pipe')!.attributes['error.type']).toBe('BadRequestException')
    expect(spans.some((span) => span.failed)).toBe(false)
  })

  test.concurrent(
    'an error is recorded once in the layer where it happened, with the app stack',
    async () => {
      const [missing, broken] = await Promise.all([app.request('/orders/404'), app.request('/orders/500')])
      expect(missing.status).toBe(404)
      expect(missing.spans.some((span) => span.failed)).toBe(false)
      expect(broken.status).toBe(500)
      const recorded = broken.spans.filter((span) => span.exceptions.length > 0)
      expect(recorded.map((span) => span.name)).toEqual(['OrdersService.find'])
      expect(recorded[0]!.exceptions[0]!['exception.message']).toBe('The database did not answer')
      expect(recorded[0]!.exceptions[0]!['exception.stacktrace']).toMatch(/at (OrdersService\.)?find .*tests/)
    },
  )

  test.concurrent(
    'an Observable is timed until its last value, and a Subject stays the same object',
    async () => {
      const [watched, same] = await Promise.all([
        app.request('/orders/7/watch'),
        app.request('/orders/changes/same'),
      ])
      expect(JSON.parse(watched.body)).toEqual({ id: 7 })
      for (const name of ['OrdersController.watch', 'OrdersService.watch']) {
        expect(watched.spans.find((span) => span.name === name)!.durationMs).toBeGreaterThan(4)
      }
      expect(JSON.parse(same.body)).toEqual({ same: true })
    },
  )

  test.concurrent(
    'a provider created for every request is measured, and excluded routes have no middleware',
    async () => {
      const { outline } = await app.request('/cart')
      expect(outline).toContain('  provider new CartController')
      expect(outline).toContain('      provider CartService.load')
      expect(outline).toContain('  middleware ArrowMiddleware')
      expect(outline.join()).not.toContain('LocaleMiddleware')
    },
  )

  test.concurrent(
    'a guard from `mixin()`, a param decorator, factories, values and arrow functions all show, by the name they were written with',
    async () => {
      const { body, outline, spans } = await app.request('/account')
      expect(JSON.parse(body)).toEqual({ id: 1, balance: 100 })
      expect(always(outline).slice(-7)).toEqual([
        '  guard AuthGuard',
        '  middleware TimingInterceptor',
        '    pipe currentUser',
        '    handler AccountController.show',
        '      provider AccountService.show',
        '        provider StripeClient.balance',
        '        provider MAILER.send',
      ])
      expect(spans.find((span) => span.layer === 'handler')!.attributes['fw.module']).toBe('AccountModule')
    },
  )

  test.concurrent(
    'invalid input lists the declared fields and the rules they broke, without anything the caller sent',
    async () => {
      const { status, spans } = await app.request('/account/orders', {
        method: 'POST',
        body: JSON.stringify({
          amount: 'secret',
          lines: [{ quantity: 1 }, { quantity: 'secret' }],
          secret: 1,
        }),
        headers: { 'content-type': 'application/json' },
      })
      expect(status).toBe(400)
      const pipe = spans.find((span) => span.name === 'ValidationPipe body')!
      expect(pipe.attributes['fw.invalid']!.split('\n').toSorted()).toEqual([
        'body.amount: isInt',
        'body.lines.*.quantity: isInt',
        'body: undeclared field',
      ])
      expect(JSON.stringify(spans.map((span) => [span.attributes, span.exceptions]))).not.toContain('secret')
    },
  )

  test.concurrent(
    'an exception filter is a step, and an error that it turns into an answer does not fail the request',
    async () => {
      const { status, body, outline, spans } = await app.request('/account/frozen')
      expect([status, JSON.parse(body)]).toEqual([409, { frozen: true }])
      expect(always(outline).at(-1)).toBe('  middleware AccountFrozenFilter')
      expect(spans.find((span) => span.kind === 'server')!.failed).toBe(false)
    },
  )

  test.concurrent(
    'a guard without a class and a middleware class with an arrow function work as they do without the SDK',
    async () => {
      const { status, headers } = await fetch(`${app.url}/cart`)
      expect([status, headers.get('x-arrow')]).toEqual([200, 'yes'])
    },
  )

  test.concurrent(
    'what a factory or a value gives is traced, and the classes, callbacks and listeners in it stay the same',
    async () => {
      const { body, outline } = await app.request('/account/untouched')
      expect(JSON.parse(body)).toEqual({ target: true, serialize: true, listeners: 0, files: true })
      expect(outline).toContain('      provider Repository.close')
    },
  )

  test.concurrent('a pipe that cannot be changed still answers what is wrong', async () => {
    const { status, body } = await app.request('/account/strict', { ...member, body: '{"amount":"x"}' })
    expect(status).toBe(400)
    expect(JSON.parse(body).message).toContain('amount must be an integer number')
  })

  test.concurrent('a method that a constructor listens with can be taken off again later', async () => {
    const response = await fetch(`${app.url}/cart/listeners`)
    expect(await response.json()).toEqual({ left: 0 })
  })

  test.concurrent('every run of a scheduled job is its own trace', async () => {
    const [job] = await app.collector.waitFor((spans) => spans.filter((span) => span.layer === 'job'))
    expect(job).toMatchObject({
      name: 'CleanupService.removeExpired',
      native: '@Interval',
      parentId: undefined,
    })
  })
})
