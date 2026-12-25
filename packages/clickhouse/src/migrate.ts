import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ClickHouseClient } from '@clickhouse/client'

const TTL_COLUMN = {
  requests: 'start_time',
  spans: 'start_time',
  exceptions: 'time',
  request_stats_1m: 'minute',
} as const

type Retention = { days: number; metricDays: number }

/** แยกคำสั่งที่จบด้วย ; ท้ายบรรทัด และตัด comment ทิ้ง */
const statementsOf = (sql: string) =>
  sql
    .replace(/^--.*$/gm, '')
    .split(/;\s*$/m)
    .map((statement) => statement.trim())
    .filter(Boolean)

/**
 * รันไฟล์ SQL ที่ยังไม่เคยรันตามลำดับชื่อ ClickHouse ไม่มี transaction ของ DDL
 * ทุกคำสั่งใน migration จึงต้องรันซ้ำได้ เช่นใช้ IF NOT EXISTS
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

/** ปรับอายุข้อมูลได้โดยแก้ตัวแปรแล้วเริ่มใหม่ partition ที่หมดอายุถูกลบทั้งก้อนจึงไม่กินแรงเครื่อง */
async function applyRetention(client: ClickHouseClient, { days, metricDays }: Retention) {
  for (const [table, column] of Object.entries(TTL_COLUMN)) {
    const ttl = table === 'request_stats_1m' ? metricDays : days
    await client.command({
      query: `ALTER TABLE ${table} MODIFY TTL toDateTime(${column}) + INTERVAL ${Math.trunc(ttl)} DAY`,
      clickhouse_settings: { materialize_ttl_after_modify: 0 },
    })
  }
}
