import Fastify from 'fastify'
import * as partners from './partners/partners.js'
import * as rooms from './rooms/rooms.js'
import { cachedSession, touchSession, verifyToken } from './session.js'
import { parseBooking } from './validate.js'

type Input<Body = unknown> = {
  Params: Record<string, string>
  Querystring: Record<string, string>
  Body: Body
}

const app = Fastify()

app.post<Input>('/bookings', async (request) => parseBooking(request.body))
app.post<Input<{ token: string }>>('/session', async (request) => verifyToken(request.body.token))
app.get<Input>('/session/:key', async (request) => cachedSession(request.params.key!))
app.post<Input>('/session/:id/touch', async (request) => touchSession(request.params.id!))
app.get<Input>('/quote/:kind', async (request) => rooms.quote(request.params.kind!, 2))
app.get<Input>('/compare/:kind', async (request) => rooms.compare(['standard', request.params.kind!]))
app.post<Input<{ room: number; from: string; to: string }>>('/reserve', async ({ body }) =>
  rooms.reserve(body.room, body.from, body.to),
)
app.post<Input<{ guest: string; amount: number }>>('/checkout', async ({ body }) =>
  rooms.checkout(body.guest, body.amount),
)
app.post<Input<{ roomId?: string; guestId?: string }>>('/move', async ({ body }) => rooms.move(body))
app.post<Input<{ rate: number }>>('/receipt', async ({ body }) => rooms.receipt(body.rate))
app.get<Input>('/time', async ({ query }) => rooms.localTime(query.zone!))
app.post<Input<{ a: string; b: string }>>('/merge', async ({ body }) => rooms.merge(body.a, body.b))
app.get('/export/csv', async () => rooms.exportCsv())
app.get('/export/pdf', async () => rooms.exportPdf())
app.get<Input>('/channels/:ms', async (request) => partners.syncChannel(Number(request.params.ms)))
app.get<Input>('/hotels/:id', async ({ params, query }) => partners.hotel(Number(params.id), query.lang!))
app.get('/slow', async () => partners.slow())
app.get<Input>('/snapshot/:id', async (request) => partners.snapshot(Number(request.params.id)))

app.setErrorHandler(async (error, request, reply) => {
  recordError(error, request, `${request.method} ${request.routeOptions.url}`)
  return reply.status(500).send()
})

await app.listen({ port: 0 })
ready(app.server)
