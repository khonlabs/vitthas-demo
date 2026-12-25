import { Pool, type QueryResultRow } from 'pg'
import { log } from './log'

const SLOW_QUERY_MS = 200

export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })

export async function query<T extends QueryResultRow>(text: string, values: unknown[] = []) {
  const startedAt = performance.now()
  const { rows } = await pool.query<T>(text, values)
  const durationMs = Math.round(performance.now() - startedAt)
  if (durationMs >= SLOW_QUERY_MS) log.warn('slow query', { durationMs, query: text })
  return rows
}
