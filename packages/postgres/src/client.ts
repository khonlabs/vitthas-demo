import { SQL } from 'bun'
import { drizzle } from 'drizzle-orm/bun-sql/postgres'
import { relations } from './relations'

export function connectPostgres(url: string, { max = 10 } = {}) {
  const client = new SQL(url, { max })
  return Object.assign(drizzle({ client, relations }), { close: () => client.close({ timeout: 5 }) })
}
export type Database = ReturnType<typeof connectPostgres>
