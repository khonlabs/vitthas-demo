import { traceService, vitthas } from '@vitthas/elysia'
import { Elysia, t } from 'elysia'
import { log, REQUEST_ID, withRequestId } from '../../shared/log'
import { ProductsService } from './products'

const products = traceService(new ProductsService())

new Elysia()
  .use(vitthas())
  .wrap((handle, request) => (...args: unknown[]) =>
    withRequestId(request.headers.get(REQUEST_ID) || crypto.randomUUID(), () => handle(...args)),
  )
  .derive({ as: 'global' }, function startTimer() {
    return { startedAt: performance.now() }
  })
  .onError({ as: 'global' }, ({ error, code, path }) => {
    if (code !== 'NOT_FOUND' && code !== 'VALIDATION') log.error('request failed', error, { path })
  })
  .onAfterResponse({ as: 'global' }, function logRequest({ request, path, query, set, startedAt }) {
    log.info('request completed', {
      method: request.method,
      path,
      query,
      status: set.status ?? 200,
      durationMs: Math.round((performance.now() - (startedAt ?? performance.now())) * 10) / 10,
    })
  })
  .get('/products', ({ query }) => products.list(query.page), {
    query: t.Object({ page: t.Numeric({ default: 0 }) }),
  })
  .get(
    '/products/:id',
    async ({ params, status }) => (await products.find(params.id)) ?? status(404, 'Product not found'),
    { params: t.Object({ id: t.Numeric() }) },
  )
  .get('/search', ({ query }) => products.search(query.q), {
    query: t.Object({ q: t.String({ minLength: 1 }) }),
  })
  .get('/prices', ({ query }) => products.prices(query.ids), {
    query: t.Object({ ids: t.ArrayQuery(t.Numeric()) }),
  })
  .listen(Number(process.env.PORT))

log.info('service started', { port: Number(process.env.PORT) })
