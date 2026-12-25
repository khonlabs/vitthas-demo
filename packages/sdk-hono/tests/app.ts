import { serve } from '@hono/node-server'
import { zValidator } from '@hono/zod-validator'
import { traceService, vitthas } from '@vitthas/hono'
import { type Context, Hono, type Next } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { mount } from 'hono/mount'
import { requestId } from 'hono/request-id'
import { streamText } from 'hono/streaming'
import { timeout } from 'hono/timeout'
import { z } from 'zod'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

class OrderMissing extends Error {}

const orders = traceService(
  {
    async find(id: number) {
      await wait(3)
      if (id === 404) throw new OrderMissing(`Order ${id} is missing`)
      if (id === 500) throw new Error('The database did not answer')
      return { id }
    },
    async pay(id: number) {
      const response = await fetch(`${process.env.BANK_URL}/charges/tok_9f8e7d6c5b4a?key=secret`)
      return { id, ...((await response.json()) as object) }
    },
    label: (id: number) => `#${id}`,
  },
  'orders',
)

async function checkSession(c: Context, next: Next) {
  await wait(2)
  if (c.req.header('authorization') !== 'Bearer ok') return c.text('Sign in first', 401)
  await next()
}

/** Works again when the handler has answered */
async function saveUsage(_: Context, next: Next) {
  await next()
  await wait(3)
  orders.label(1)
}

const id = zValidator('param', z.object({ id: z.coerce.number() }))

/** Answers its own errors, so Hono hides its handlers behind functions of its own */
const reports = new Hono()
  .onError((_, c) => c.text('The report failed', 503))
  .get('/daily', () => {
    throw new Error('No sales yet')
  })

const app = vitthas(new Hono())

app.use(requestId({ generator: () => 'fixed' }))
app.onError(function toJson(error, c) {
  if (error instanceof HTTPException) return error.getResponse()
  if (error instanceof OrderMissing) return c.json({ error: error.message }, 404)
  return c.json({ error: error.message }, 500)
})

app
  .get('/', (c) => c.text('Hello'))
  .get('/orders/:id', id, async function getOrder(c) {
    const order = await orders.find(c.req.valid('param').id)
    return c.json({ ...order, label: orders.label(order.id) })
  })
  .post(
    '/orders/:id/pay',
    bodyLimit({ maxSize: 100 }),
    checkSession,
    saveUsage,
    id,
    zValidator('json', z.object({ amount: z.number() })),
    async (c) => c.json(await orders.pay(c.req.valid('param').id)),
  )
  .post('/upload', async (c) => c.text(String((await c.req.text()).length)))
  .get('/teapot', () => {
    throw new HTTPException(418, { message: 'I am a teapot' })
  })
  .get('/slow', timeout(20), async (c) => {
    await wait(60)
    return c.text('too late')
  })
  .get('/export', (c) =>
    streamText(c, async (stream) => {
      await stream.write('first,')
      await wait(3)
      await stream.write('second')
    }),
  )
  .get('/twice', async (c) => c.text(await (await app.request('/')).text()))
  .all('/auth/*', (c) => c.text(c.req.path))
  .get('/files/*', async function serveFiles(c, next) {
    await next()
    c.res.headers.set('x-files', '1')
  })
  .route('/reports', reports)

app.basePath('/api/v1').get('/status', (c) => c.text('fine'))
app.all(
  '/legacy/*',
  mount((request) => new Response(new URL(request.url).pathname)),
)

const port = Number(process.env.PORT)
if (process.versions.bun) {
  Bun.serve({ port, fetch: app.fetch })
  console.log('listening')
} else serve({ port, fetch: app.fetch }, () => console.log('listening'))
