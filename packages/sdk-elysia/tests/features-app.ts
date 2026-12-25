import { AsyncLocalStorage } from 'node:async_hooks'
import { node } from '@elysiajs/node'
import { traceService, vitthas } from '@vitthas/elysia'
import { Elysia, sse, status, t } from 'elysia'
import { z } from 'zod'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const orders = traceService(
  {
    async next() {
      await wait(3)
      return 'order'
    },
    async lost() {
      await wait(2)
      throw new Error('The database went away')
    },
  },
  'orders',
)

class OrderMissing extends Error {}
/** Libraries put the status of another service on their errors */
class BankError extends Error {
  status = 404
}

const tenant = new AsyncLocalStorage<string>()

/** Hooks without names, as most apps write them */
const auth = new Elysia({ name: 'auth' })
  .derive({ as: 'scoped' }, () => ({ user: 'somchai', plan: 'free' }))
  .macro({
    role: (role: string) => ({
      beforeHandle: () => (role === 'nobody' ? status(403) : undefined),
    }),
  })

/** Elysia builds an app in three ways, and each one calls the functions of the app from other code */
const SETTINGS = { default: {}, precompile: { precompile: true }, dynamic: { aot: false } }

const app = new Elysia({
  adapter: typeof Bun === 'undefined' ? node() : undefined,
  ...SETTINGS[process.env.SETTING as keyof typeof SETTINGS],
})
  .use(vitthas())
  // `@elysiajs/cron` keeps its jobs like this
  .state('cron', { cleanup: { fn: () => orders.next() } })
  .use(auth)
  .onBeforeHandle(function setTenant({ request }) {
    tenant.enterWith(request.headers.get('x-tenant') ?? 'none')
  })
  .onAfterResponse(async function audit() {
    await wait(2)
  })
  .onError(({ error, set }) => {
    if (error instanceof OrderMissing) {
      set.status = 404
      return 'No such order'
    }
    if (error instanceof BankError) {
      set.status = 502
      return 'The bank is down'
    }
  })
  .get('/tenant', () => tenant.getStore())
  .get('/order/missing', () => {
    throw new OrderMissing('No order 7')
  })
  .get('/order/unpaid', async () => {
    throw new BankError('No such account')
  })
  .get('/feed', async function* () {
    yield sse('first')
    yield sse(await orders.next())
  })
  .get('/feed/broken', async function* () {
    yield 'first'
    yield orders.lost()
  })
  .get('/role', () => 'ok', { role: 'nobody' })
  .get('/typo', () => ({ total: 'free' }) as unknown as { total: number }, {
    response: t.Object({ total: t.Number() }),
  })
  .get('/loop', () => {
    const order: { self?: unknown } = {}
    order.self = order
    return order
  })
  .get('/returned', () => new Error('Returned, not thrown'))
  .get('/session', ({ cookie }) => String(cookie.session?.value), {
    cookie: t.Cookie({ session: t.Optional(t.String()) }, { secrets: 'secret', sign: ['session'] }),
  })
  .post('/basket', ({ body }) => body, {
    body: t.Object({
      items: t.Array(t.Object({ price: t.Number() })),
      notes: t.Optional(t.Record(t.String(), t.Number())),
    }),
  })
  .post('/order', ({ body }) => body, {
    body: z.object({ email: z.email(), code: z.string().refine(async () => Boolean(await orders.next())) }),
  })
  .post('/import', ({ body }) => typeof body, {
    parse: function readCsv({ contentType }) {
      if (contentType === 'text/csv') throw new Error('Line 3 has no comma')
    },
  })
  .get('/self', async () => (await app.handle(new Request('http://localhost/tenant'))).text())
  .get('/cleanup', async ({ store }) => {
    await store.cron.cleanup.fn()
    return 'cleaned'
  })
  .ws('/chat', {
    async message(socket, message) {
      if (message === 'bad') throw new Error('Cannot read this message')
      socket.send(await orders.next())
    },
  })
  .listen(Number(process.env.PORT), () => console.log('listening'))
