import { join } from 'node:path'
import { connectClickHouse } from '@vitthas/clickhouse'
import { migrateClickHouse } from '@vitthas/clickhouse/migrate'
import { connectPostgres, createProject, createSettings, type Database, schema } from '@vitthas/postgres'
import { migratePostgres } from '@vitthas/postgres/migrate'
import { createSealer } from '@vitthas/runtime'
import { sql } from 'drizzle-orm'

const packages = join(import.meta.dir, '../..')
const POSTGRES = 'postgres://vitthas:vitthas@localhost:5432'
/** Shared by tests that sign in or open encrypted settings */
export const TEST_SECRET = 'integration-test-secret-0123456789'
const CLICKHOUSE = { url: 'http://localhost:8123', username: 'vitthas', password: 'vitthas' }

/**
 * Real, empty databases for one integration test file. Run `bun run infra` first.
 * Each file gets its own database, so files run in parallel and never touch your development data.
 */
export async function createTestDatabases() {
  const name = `test_${crypto.randomUUID().replaceAll('-', '')}`
  const adminPostgres = connectPostgres(`${POSTGRES}/vitthas`, { max: 1 })
  const adminClickHouse = connectClickHouse({ ...CLICKHOUSE, database: 'default' })
  await Promise.all([
    adminPostgres.execute(sql.raw(`CREATE DATABASE ${name}`)),
    adminClickHouse.client.command({ query: `CREATE DATABASE ${name}` }),
  ])

  const postgres = connectPostgres(`${POSTGRES}/${name}`)
  const clickhouse = connectClickHouse({ ...CLICKHOUSE, database: name })
  await Promise.all([
    migratePostgres(postgres, join(packages, 'postgres/migrations')),
    migrateClickHouse(clickhouse.client, join(packages, 'clickhouse/migrations'), {
      days: 30,
      metricDays: 90,
    }),
  ])

  return {
    name,
    postgres,
    clickhouse,
    settings: createSettings(postgres, await createSealer(TEST_SECRET)),
    /** For a separate process that needs the same databases */
    env: { DATABASE_URL: `${POSTGRES}/${name}`, CLICKHOUSE_DB: name, VITTHAS_SECRET: TEST_SECRET },
    async drop() {
      await Promise.all([postgres.close(), clickhouse.close()])
      await Promise.all([
        adminPostgres.execute(sql.raw(`DROP DATABASE ${name} WITH (FORCE)`)),
        adminClickHouse.client.command({ query: `DROP DATABASE ${name}` }),
      ])
      await Promise.all([adminPostgres.close(), adminClickHouse.close()])
    },
  }
}

/** A project in the first organization. Creates the organization when the test has no users. */
export async function createTestProject(postgres: Database, name = 'Shop') {
  const existing = await postgres.query.organization.findFirst({ orderBy: { createdAt: 'asc' } })
  const [created] = existing
    ? [existing]
    : await postgres.insert(schema.organization).values({ name: 'Test' }).returning()
  return createProject(postgres, { organizationId: created!.id, name })
}
