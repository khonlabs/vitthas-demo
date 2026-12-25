import { node } from '@elysiajs/node'
import { traceService, vitthas } from '@vitthas/elysia'
import { Elysia, status, t } from 'elysia'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- the pattern that the Elysia guide recommends
abstract class OrderService {
  static async find(id: number) {
    await wait(3)
    if (id === 404) throw new OrderMissing()
    if (id === 500) throw new Error('The database did not answer')
    return { id }
  }

  static async pay(id: number) {
    const response = await fetch(`${process.env.BANK_URL}/charges/tok_9f8e7d6c5b4a?key=secret`)
    return { id, ...((await response.json()) as object) }
  }

  static label(id: number) {
    return `#${id}`
  }
}
traceService(OrderService)

class OrderMissing extends Error {
  status = 404
}

const auth = new Elysia({ name: 'auth' }).macro({
  signedIn: {
    resolve: async function checkSession({ headers }) {
      await wait(2)
      if (headers.authorization !== 'Bearer ok') return status(401)
      return { user: 'somchai' }
    },
  },
})

const orders = new Elysia({ prefix: '/orders' })
  .use(auth)
  .derive(function locale({ headers }) {
    return { locale: headers['accept-language'] ?? 'th' }
  })
  .get(
    '/:id',
    async function getOrder({ params }) {
      const order = await OrderService.find(params.id)
      return { ...order, label: OrderService.label(order.id) }
    },
    { params: t.Object({ id: t.Number() }) },
  )
  .post('/:id/pay', ({ params }) => OrderService.pay(params.id), {
    signedIn: true,
    params: t.Object({ id: t.Number() }),
    body: t.Object({ amount: t.Number() }),
    beforeHandle: function requireMember() {},
  })

new Elysia({ adapter: typeof Bun === 'undefined' ? node() : undefined })
  .use(vitthas())
  .onRequest(function requestId({ set }) {
    set.headers['x-request-id'] = '1'
  })
  .onRequest(({ request }) => {
    if (new URL(request.url).pathname === '/broken-hook') throw new Error('hook failed')
  })
  .onAfterHandle(function addTiming() {})
  .onError(function toJson({ error, set }) {
    if (error instanceof OrderMissing) {
      set.status = 404
      return { error: 'Not found' }
    }
  })
  .use(orders)
  .get('/hello', 'Hello')
  .get('/export', async function* () {
    yield 'first,'
    await wait(3)
    yield 'second'
  })
  .get('/export/broken', async function* () {
    yield 'first,'
    await wait(3)
    throw new Error('The export stopped halfway')
  })
  .get('/admin', () => 'secret', {
    beforeHandle: function onlyAdmin() {
      return status(403)
    },
  })
  .group('/reports', (app) =>
    app
      .mapResolve(function loadUser({ headers }) {
        return { user: headers.authorization }
      })
      .get('/daily', () => 'report'),
  )
  .listen(Number(process.env.PORT), () => console.log('listening'))
