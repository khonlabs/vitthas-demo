import express, { type ErrorRequestHandler } from 'express'
import { CatalogService } from './catalog/catalog.service.js'
import { migrate } from './lib/db.js'
import { OrdersService } from './orders/orders.service.js'
import { UsersRepository } from './users/users.repository.js'

const orders = new OrdersService()
const users = new UsersRepository()
const catalog = new CatalogService()
const upstream = (status: string) => `${process.env.UPSTREAM_URL}/${status}`

const app = express()
app.use(express.json())

app.post('/orders', async (req, res) => {
  res.json(await orders.create(req.body))
})
app.post('/cart/preview', (req, res) => {
  res.json(orders.preview(req.body))
})
app.post('/cart/shipping', (req, res) => {
  res.json(orders.shipping(req.body))
})
app.post('/cart/merge', async (req, res) => {
  res.json(await orders.merge(req.body.from, req.body.into))
})
app.post('/cart/archive', async (req, res) => {
  res.json(await orders.archive(req.body))
})
app.post('/installments', (req, res) => {
  res.json(orders.installment(req.body.total, req.body.months))
})
app.get('/orders/:id', async (req, res) => {
  res.json(await orders.find(req.params.id))
})
app.post('/orders/:id/cancel', async (req, res) => {
  res.json(await orders.cancel(req.params.id))
})
app.get('/orders/:id/tracking', async (req, res) => {
  res.json(await orders.track(upstream(req.query.status as string)))
})
app.post('/users', async (req, res) => {
  res.json(await users.create(req.body.email))
})
app.get('/users/:id', async (req, res) => {
  res.json(await users.find(req.params.id))
})
app.get('/users/:id/coupons', async (req, res) => {
  res.json(await users.coupons(req.params.id))
})
app.get('/premium/:username', (req, res) => {
  res.json(users.requireSubscription(req.params.username))
})
app.post('/settings', (req, res) => {
  res.json(users.settings(req.body.raw))
})
app.get('/images/:name', async (req, res) => {
  res.send(await catalog.image(req.params.name))
})
app.get('/stock', async (req, res) => {
  res.json(await catalog.stock(upstream(req.query.status as string)))
})
app.get('/recommendations', async (_req, res) => {
  res.json(await catalog.recommend(process.env.CLOSED_URL!))
})
app.get('/reports/best', async (_req, res) => {
  res.json(await catalog.bestSellers())
})
app.get('/reports/slow', async (_req, res) => {
  res.json(await catalog.slowMovers())
})
app.get('/breadcrumb/:name', (req, res) => {
  const category: { name: string; parent?: object } = { name: req.params.name }
  category.parent = category
  res.json(catalog.breadcrumb(category as never))
})
app.get('/expiry/:date', (req, res) => {
  res.json(catalog.expiry(req.params.date))
})
app.get('/search/:term', (req, res) => {
  res.json(catalog.search(req.params.term))
})
// These two are in the same file without function names, but they are different issues
app.get('/me/wishlist', (req, res) => {
  const { session } = req as unknown as { session: { user: { id: string } } }
  res.json({ owner: session.user.id, items: [] })
})
app.get('/me/reviews', (req, res) => {
  const { session } = req as unknown as { session: { user: { id: string } } }
  res.json({ author: session.user.id, reviews: [] })
})

const onError: ErrorRequestHandler = (error, req, res, _next) => {
  recordError(error, req, `${req.method} ${req.route?.path}`)
  res.status(500).end()
}
app.use(onError)

await migrate()
const server = app.listen(0, () => ready(server))
