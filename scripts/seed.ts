/**
 * ใส่ข้อมูลจำลองให้เครื่องของนักพัฒนา ต้องเปิด `bun run dev` ไว้ก่อน
 * สร้างโปรเจกต์ตรงในฐานข้อมูล แต่ telemetry เข้าทาง OTLP เหมือนแอปจริง
 *
 *   bun run seed                 ทุกระบบ ย้อนหลัง 24 ชั่วโมง
 *   bun run seed talad-shop      เฉพาะระบบเดียว
 *   bun run seed --live          ส่งต่อเนื่องหลังจากนั้น
 */
import { parseArgs } from 'node:util'
import { connectPostgres, recreateSampleProject } from '../packages/postgres/src'
import { readEnv } from '../packages/runtime/src'
import { SCENARIOS, simulate } from '../packages/simulator/src'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    live: { type: 'boolean', default: false },
    endpoint: { type: 'string', default: 'http://localhost:4318' },
  },
})
const scenarios = SCENARIOS.filter((s) => positionals.length === 0 || positionals.includes(s.id))
const postgres = connectPostgres(readEnv().DATABASE_URL)

await Promise.all(
  scenarios.map(async (scenario) => {
    const { apiKey } = await recreateSampleProject(postgres, scenario.name)
    console.log(`ส่งข้อมูลของ ${scenario.name}`)
    await simulate({ scenario, apiKey: apiKey.secret, endpoint: values.endpoint, live: values.live })
    console.log(`ส่งข้อมูลย้อนหลังของ ${scenario.name} ครบแล้ว`)
  }),
)
await postgres.close()
