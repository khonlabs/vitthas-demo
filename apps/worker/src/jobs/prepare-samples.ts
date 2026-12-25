import { type ClickHouse, rawAs, removeTelemetry } from '@vitthas/clickhouse'
import { createApiKey, schema } from '@vitthas/postgres'
import { SCENARIOS, simulate } from '@vitthas/simulator'
import { eq } from 'drizzle-orm'
import type { Job, JobContext } from '../job'
import { detectIssues } from './detect-issues'
import { groupErrors } from './group-errors'

const { apiKey, project } = schema

const POLL_MS = 250
/** ตัวรับรอ trace ให้ครบไม่กี่วินาทีก่อนเขียน เกินนี้คือมีบางอย่างผิดปกติ */
const STORE_TIMEOUT_MS = 60_000

const storedTraces = async ({ query }: ClickHouse, projectId: string) => {
  const [row] = await query
    .table('requests')
    .select([rawAs<number, 'traces'>('uniqExact(trace_id)', 'traces')])
    .where('project_id', 'eq', projectId)
    .execute()
  return row?.traces ?? 0
}

async function waitUntilStored(clickhouse: ClickHouse, projectId: string, traces: number) {
  const deadline = Date.now() + STORE_TIMEOUT_MS
  while ((await storedTraces(clickhouse, projectId)) < traces) {
    if (Date.now() > deadline) throw new Error('ตัวรับยังเขียนข้อมูลตัวอย่างไม่ครบ')
    await Bun.sleep(POLL_MS)
  }
}

type Sample = Pick<typeof project.$inferSelect, 'id' | 'name'>

async function prepare(context: JobContext, endpoint: string, { id, name }: Sample) {
  const { postgres, clickhouse } = context
  const scenario = SCENARIOS.find((candidate) => candidate.name === name)
  if (!scenario) throw new Error(`ไม่มีระบบจำลองชื่อ ${name}`)
  // รอบก่อนอาจหยุดกลางคัน เริ่มจากว่างเสมอจึงได้ข้อมูลชุดเดียว
  await removeTelemetry(clickhouse, [id])
  await postgres.delete(apiKey).where(eq(apiKey.projectId, id))
  const { secret } = await createApiKey(postgres, { projectId: id, name: 'ข้อมูลตัวอย่าง' })
  const traces = await simulate({ scenario, endpoint, apiKey: secret, seed: scenario.seed })
  await waitUntilStored(clickhouse, id, traces)
  // ตรวจเลยไม่รอรอบถัดไป ผู้ใช้จึงเห็นปัญหาครบตั้งแต่ครั้งแรกที่เปิด
  await groupErrors.run(context)
  await detectIssues.run(context)
  await postgres.update(project).set({ sample: 'ready' }).where(eq(project.id, id))
}

/** เติมข้อมูลให้โปรเจกต์ตัวอย่างที่ผู้ใช้เพิ่งกดสร้าง ส่งผ่านตัวรับเหมือนแอปจริง ล้มเหลวแล้วลองใหม่ในรอบถัดไป */
export const prepareSamples = (endpoint: string): Job => ({
  name: 'prepare-samples',
  everyMs: 1_000,
  async run(context) {
    const samples = await context.postgres.query.project.findMany({
      columns: { id: true, name: true },
      where: { sample: 'preparing' },
    })
    for (const sample of samples) await prepare(context, endpoint, sample)
  },
})
