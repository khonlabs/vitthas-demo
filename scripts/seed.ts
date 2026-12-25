/**
 * ใส่ข้อมูลจำลองให้เครื่องของนักพัฒนา ต้องเปิด `bun run dev` ไว้ก่อน
 * สร้างโปรเจกต์ตรงในฐานข้อมูล แต่ telemetry เข้าทาง OTLP เหมือนแอปจริง
 *
 *   bun run seed                 ทุกระบบ ย้อนหลัง 24 ชั่วโมง
 *   bun run seed talad-shop      เฉพาะระบบเดียว
 *   bun run seed --live          ส่งต่อเนื่องหลังจากนั้น
 */
import { parseArgs } from 'node:util'
import { and, eq } from 'drizzle-orm'
import { connectPostgres, createProject, schema } from '../packages/postgres/src'
import { readEnv } from '../packages/runtime/src'
import { SCENARIOS, type Scenario, simulate } from '../packages/simulator/src'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    live: { type: 'boolean', default: false },
    endpoint: { type: 'string', default: 'http://localhost:4318' },
  },
})
const scenarios = SCENARIOS.filter((s) => positionals.length === 0 || positionals.includes(s.id))
const postgres = connectPostgres(readEnv().DATABASE_URL)

/** รันซ้ำแล้วเริ่มใหม่จากศูนย์ ข้อมูลจำลองของรอบก่อนจึงไม่ปนกัน */
async function recreate({ name }: Scenario) {
  await postgres
    .delete(schema.project)
    .where(and(eq(schema.project.name, name), eq(schema.project.isSample, true)))
  const { apiKey } = await createProject(postgres, { name, isSample: true })
  return apiKey.secret
}

await Promise.all(
  scenarios.map(async (scenario) => {
    const apiKey = await recreate(scenario)
    console.log(`ส่งข้อมูลของ ${scenario.name}`)
    await simulate({ scenario, apiKey, endpoint: values.endpoint, live: values.live })
    console.log(`ส่งข้อมูลย้อนหลังของ ${scenario.name} ครบแล้ว`)
  }),
)
await postgres.close()
