import pg from 'pg'

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })

const { hostname, port } = new URL(process.env.CLOSED_URL!)
/** The reporting database, which is down */
export const reports = new pg.Pool({ host: hostname, port: Number(port) })

export async function query<T extends pg.QueryResultRow>(text: string, values: unknown[] = []) {
  const { rows } = await pool.query<T>(text, values)
  return rows
}

export async function migrate() {
  await pool.query(`
    DROP SCHEMA IF EXISTS corpus_shop CASCADE;
    CREATE SCHEMA corpus_shop;
    CREATE TABLE corpus_shop.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL);
    CREATE TABLE corpus_shop.orders (id text PRIMARY KEY, total integer NOT NULL CHECK (total >= 0));
  `)
}
