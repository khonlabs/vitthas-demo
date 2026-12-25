import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ClickHouseClient } from '@clickhouse/client'

/** `days` is how long detailed data is kept. `metricDays` is for summarized data, which is much smaller. */
type Retention = { days: number; metricDays: number }

const TTL = {
  requests: ['start_time', 'days'],
  spans: ['start_time', 'days'],
  exceptions: ['time', 'days'],
  request_stats_1m: ['minute', 'metricDays'],
  error_groups: ['latest.time', 'metricDays'],
} as const

/** Splits statements at a ; at the end of a line and drops comments */
const statementsOf = (sql: string) =>
  sql
    .replace(/^--.*$/gm, '')
    .split(/;\s*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean)

/**
 * Runs SQL files that have not run yet, in order of name. ClickHouse has no DDL transactions,
 * so every statement in a migration must be safe to run again, for example with IF NOT EXISTS.
 */
export async function migrateClickHouse(client: ClickHouseClient, folder: string, retention: Retention) {
  await client.command({
    query: `CREATE TABLE IF NOT EXISTS schema_migrations (name String, applied_at DateTime DEFAULT now())
            ENGINE = MergeTree ORDER BY name`,
  })
  const rows = await client.query({ query: 'SELECT name FROM schema_migrations', format: 'JSONEachRow' })
  const applied = new Set((await rows.json<{ name: string }>()).map((row) => row.name))
  const pending = (await readdir(folder)).filter((name) => name.endsWith('.sql') && !applied.has(name)).sort()
  for (const name of pending) {
    for (const query of statementsOf(await readFile(join(folder, name), 'utf8')))
      await client.command({ query })
    await client.insert({ table: 'schema_migrations', values: [{ name }], format: 'JSONEachRow' })
  }
  await applyRetention(client, retention)
  return pending
}

/** Retention changes with the variable and a restart. Expired partitions are dropped whole, so this costs little. */
async function applyRetention(client: ClickHouseClient, retention: Retention) {
  for (const [table, [column, age]] of Object.entries(TTL)) {
    await client.command({
      query: `ALTER TABLE ${table} MODIFY TTL toDateTime(${column}) + INTERVAL ${Math.trunc(retention[age])} DAY`,
      clickhouse_settings: { materialize_ttl_after_modify: 0 },
    })
  }
}
