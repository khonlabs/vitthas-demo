import { createServer } from 'node:http'
import { setRoute, start, startStep, traceCall } from '@vitthas/sdk'
import pg from 'pg'
import postgres from 'postgres'

start('nestjs')

const url = process.env.DATABASE_URL!
type Query = (sql: string, values?: unknown[]) => Promise<unknown>

const pool = new pg.Pool({ connectionString: url, max: 1 })
const postgresJs = postgres(url, { max: 1 })
const clients: Record<string, Query> = {
  pg: (sql, values) => pool.query(sql, values),
  'postgres.js': (sql, values) => postgresJs.unsafe(sql, values as string[]),
}
if (typeof Bun !== 'undefined') {
  const bun = new Bun.SQL(url, { max: 1 })
  clients['Bun.sql'] = (sql, values) => bun.unsafe(sql, values)
}

async function placeOrder(query: Query) {
  await query(`SELECT oid FROM pg_class WHERE relname = 'secret' AND oid <> $1`, [7])
  await query('SELECT * FROM missing_table')
}

createServer(async (request, response) => {
  const client = decodeURIComponent(request.url!.slice(1))
  setRoute('/:client')
  const step = startStep({ name: 'placeOrder', layer: 'handler', native: 'test' })
  await traceCall(step, () => placeOrder(clients[client]!)).catch(() => {
    response.statusCode = 500
  })
  response.end()
}).listen(Number(process.env.PORT), () => console.log('listening'))
