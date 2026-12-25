import { Elysia, t } from 'elysia'

/** The variants that are not chosen must not even be loaded, or the baseline would carry some of the SDK's cost. */
async function telemetry() {
  if (process.env.TELEMETRY === 'vitthas') {
    const { traceService, vitthas } = await import('@vitthas/elysia')
    return { plugin: vitthas(), traceService }
  }
  const traceService = <T>(service: T) => service
  if (process.env.TELEMETRY !== 'opentelemetry') return { plugin: new Elysia(), traceService }
  const { opentelemetry } = await import('@elysiajs/opentelemetry')
  const { PgInstrumentation } = await import('@opentelemetry/instrumentation-pg')
  return { plugin: opentelemetry({ instrumentations: [new PgInstrumentation()] }), traceService }
}

const { plugin, traceService } = await telemetry()
// OpenTelemetry instrumentation has to start before `pg` is loaded.
const { OrdersService, ProductsService } = await import('./shop')
const { isSignedIn } = await import('./session')

const orders = traceService(new OrdersService())
const products = traceService(new ProductsService())
const id = t.Object({ id: t.Numeric() })

new Elysia()
  .use(plugin)
  .get('/ping', () => ({ ok: true }))
  .onBeforeHandle(function requireSession({ headers, status }) {
    if (!isSignedIn(headers.authorization)) return status(401)
  })
  .get('/products/:id', ({ params }) => products.find(params.id), { params: id })
  .get('/orders/:id', ({ params }) => orders.find(params.id), { params: id })
  .post('/orders', ({ body }) => orders.create(body), {
    body: t.Object({
      customerId: t.Integer(),
      items: t.Array(t.Object({ productId: t.Integer(), quantity: t.Integer({ minimum: 1 }) }), {
        minItems: 1,
      }),
    }),
  })
  .listen(3000)
