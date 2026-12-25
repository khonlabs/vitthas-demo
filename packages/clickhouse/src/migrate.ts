import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ClickHouseClient } from '@clickhouse/client'

/** `days` คืออายุของข้อมูลละเอียด `metricDays` คืออายุของข้อมูลที่สรุปแล้วซึ่งเล็กกว่ามาก */
type Retention = { days: number; metricDays: number }

const TTL = {
  requests: ['start_time', 'days'],
  spans: ['start_time', 'days'],
  exceptions: ['time', 'days'],
  request_stats_1m: ['minute', 'metricDays'],
  error_groups: ['latest.time', 'metricDays'],
} as const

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
async function applyRetention(client: ClickHouseClient, retention: Retention) {
  for (const [table, [column, age]] of Object.entries(TTL)) {
    await client.command({
      query: `ALTER TABLE ${table} MODIFY TTL toDateTime(${column}) + INTERVAL ${Math.trunc(retention[age])} DAY`,
      clickhouse_settings: { materialize_ttl_after_modify: 0 },
    })
  }
}
