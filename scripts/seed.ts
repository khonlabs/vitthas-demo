/**
 * ใส่ข้อมูลจำลองให้เครื่องของนักพัฒนา ต้องเปิด `bun run dev` แล้วสร้างบัญชีแรกในหน้าเว็บก่อน
 * ข้อมูลเข้าไปอยู่ในองค์กรแรก เพราะโปรเจกต์เห็นได้เฉพาะคนในองค์กร
 *
 * สร้างโปรเจกต์ตรงในฐานข้อมูล แต่ telemetry เข้าทาง OTLP เหมือนแอปจริง
 *
 *   bun run seed                 ทุกระบบ ย้อนหลัง 24 ชั่วโมง
 *   bun run seed talad-shop      เฉพาะระบบเดียว
 *   bun run seed --live          ส่งต่อเนื่องหลังจากนั้น
 */
import { parseArgs } from 'node:util'
import { connectPostgres, recreateSampleProject } from '@vitthas/postgres'
import { readEnv } from '@vitthas/runtime'
import { SCENARIOS, simulate } from '@vitthas/simulator'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    live: { type: 'boolean', default: false },
    endpoint: { type: 'string', default: 'http://localhost:4318' },
  },
})
const scenarios = SCENARIOS.filter((s) => positionals.length === 0 || positionals.includes(s.id))
const postgres = connectPostgres(readEnv().DATABASE_URL)
const organization = await postgres.query.organization.findFirst({ orderBy: { createdAt: 'asc' } })
if (!organization) {
  console.error('ยังไม่มีองค์กร เปิด http://localhost:3000 สร้างบัญชีแรกก่อน แล้วรันคำสั่งนี้ใหม่')
  process.exit(1)
}

await Promise.all(
  scenarios.map(async (scenario) => {
    const { apiKey } = await recreateSampleProject(postgres, {
      organizationId: organization.id,
      name: scenario.name,
      sample: 'ready',
    })
    console.log(`ส่งข้อมูลของ ${scenario.name}`)
    await simulate({ scenario, apiKey: apiKey.secret, endpoint: values.endpoint, live: values.live })
    console.log(`ส่งข้อมูลย้อนหลังของ ${scenario.name} ครบแล้ว`)
  }),
)
await postgres.close()
