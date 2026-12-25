import { join } from 'node:path'
import { connectClickHouse } from '@vitthas/clickhouse'
import { migrateClickHouse } from '@vitthas/clickhouse/migrate'
import { connectPostgres, createProject, createSettings, type Database, schema } from '@vitthas/postgres'
import { migratePostgres } from '@vitthas/postgres/migrate'
import { createSealer } from '@vitthas/runtime'
import { sql } from 'drizzle-orm'

const packages = join(import.meta.dir, '../..')
const POSTGRES = 'postgres://vitthas:vitthas@localhost:5432'
/** เทสต์ที่ต้องเข้าสู่ระบบหรือเปิดค่าที่เข้ารหัสใช้ตัวเดียวกัน */
export const TEST_SECRET = 'integration-test-secret-0123456789'
const CLICKHOUSE = { url: 'http://localhost:8123', username: 'vitthas', password: 'vitthas' }

/**
 * ฐานข้อมูลจริงที่ว่างเปล่าสำหรับ integration test หนึ่งไฟล์ ต้องเปิด `bun run infra` ไว้ก่อน
 * แต่ละไฟล์ได้ database ของตัวเอง จึงรันพร้อมกันได้และไม่แตะข้อมูลที่กำลังพัฒนาอยู่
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
    /** สำหรับ process แยกที่ต้องต่อฐานข้อมูลชุดเดียวกัน */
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

/** โปรเจกต์ในองค์กรแรก สร้างองค์กรให้เมื่อเทสต์นั้นไม่มีผู้ใช้ */
export async function createTestProject(postgres: Database, name = 'Shop') {
  const existing = await postgres.query.organization.findFirst({ orderBy: { createdAt: 'asc' } })
  const [created] = existing
    ? [existing]
    : await postgres.insert(schema.organization).values({ name: 'Test' }).returning()
  return createProject(postgres, { organizationId: created!.id, name })
}
