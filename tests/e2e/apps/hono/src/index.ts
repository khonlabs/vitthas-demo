import type { Next } from 'hono'

async function requireUser(_: unknown, next: Next) {
  await Bun.sleep(2)
  await next()
}

// The test puts the code from the Connect page above this file, and `app` comes from that code
app.get('/orders/:id', requireUser, async (c) => {
  await Bun.sleep(20)
  return c.json({ id: c.req.param('id') })
})

export default { port: Number(process.env.PORT), fetch: app.fetch }
