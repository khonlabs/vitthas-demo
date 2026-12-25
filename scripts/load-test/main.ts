/**
 * พิสูจน์สองเรื่องของตัวรับกับฐานข้อมูลจริง ต้องเปิด `bun run infra` ไว้ก่อน ใช้เวลาราวหนึ่งนาที
 *
 *   1. ตัวเลขไม่เปลี่ยนไม่ว่าจะเก็บ trace กี่เปอร์เซ็นต์ แม้ข้อมูลมาไม่พร้อมกัน ส่งซ้ำ หรือฐานข้อมูลหยุดกลางคัน
 *   2. หน่วยความจำมีเพดาน เมื่อรับไม่ไหวจะขอให้ส่งใหม่แทนที่จะโตไปเรื่อย ๆ
 *
 *   bun run load-test
 */
import type { SamplingPolicy } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { createTestDatabases, createTestProject } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { startMeasuredIngest } from './ingest'
import { createSender } from './sender'
import { createSwitchableProxy } from './switchable-proxy'

const BASELINES = [100, 25, 5, 0]
const MEMORY_LIMIT_MB = 64
/** ทั้ง process: ตัวโปรแกรมราว 100 MB, ข้อมูลที่ถือไว้ และขยะที่รอเก็บ ถ้าไม่มีเพดานโหลดชุดนี้จะใช้เกิน 1 GB */
const PROCESS_CEILING_MB = 400
const RATES = [400, 1_600, 6_400, 12_800]
const STAGE_SECONDS = 8

const db = await createTestDatabases()
const problems: string[] = []
const markdownTable = (rows: Record<string, string | number>[]) => {
  const columns = Object.keys(rows[0]!)
  const lines = [columns, columns.map(() => '---'), ...rows.map((row) => columns.map((c) => row[c]))]
  return lines.map((cells) => `| ${cells.join(' | ')} |`).join('\n')
}
const count = (n: number) => n.toLocaleString('en-US')

async function newProject(name: string, policy: Partial<SamplingPolicy> = {}) {
  const { project, apiKey } = await createTestProject(db.postgres, name)
  const { samplingPolicy } = schema
  await db.postgres.update(samplingPolicy).set(policy).where(eq(samplingPolicy.projectId, project.id))
  return { id: project.id, secret: apiKey.secret }
}

/** ค่าที่หน้าจอแสดง คิดแบบแม่นยำเต็มที่เพื่อให้ต่างกันหนึ่งคำขอก็เห็น */
async function measure(projectId: string) {
  const query = `
    SELECT countIf(is_root) AS traces, count() AS requests, countIf(failed) AS failures,
           round(quantileExactIf(0.5)(duration_ms, is_root), 3) AS p50,
           round(quantileExactIf(0.95)(duration_ms, is_root), 3) AS p95,
           (SELECT sum(requests) FROM request_stats_1m WHERE project_id = {id:UUID}) AS counted,
           (SELECT count() FROM exceptions WHERE project_id = {id:UUID}) AS exceptions,
           (SELECT count() FROM spans WHERE project_id = {id:UUID}) AS spans
    FROM requests WHERE project_id = {id:UUID}`
  const result = await db.clickhouse.client.query({
    query,
    query_params: { id: projectId },
    format: 'JSONEachRow',
  })
  const [row] = await result.json<Record<string, number>>()
  return row!
}

async function numbersStayTheSame() {
  const [postgres, clickhouse] = await Promise.all([createSwitchableProxy(5432), createSwitchableProxy(8123)])
  const projects = await Promise.all(
    BASELINES.map((baselinePercent) => newProject(`เก็บ ${baselinePercent}%`, { baselinePercent })),
  )
  const ingest = await startMeasuredIngest({
    DATABASE_URL: `postgres://vitthas:vitthas@127.0.0.1:${postgres.port}/${db.name}`,
    CLICKHOUSE_URL: `http://127.0.0.1:${clickhouse.port}`,
    CLICKHOUSE_DB: db.name,
  })
  const apiKeys = projects.map((project) => project.secret)
  const sender = createSender(
    { endpoint: ingest.endpoint, apiKeys },
    { splitServices: true, resendRatio: 0.05 },
  )
  // PostgreSQL หยุดนานกว่าเวลาที่ตัวรับจำ API key ไว้
  const outages = Bun.sleep(3_000).then(() =>
    Promise.all([postgres.outage(35_000), clickhouse.outage(15_000)]),
  )
  await Promise.all([sender.run(50, 40), outages])
  await ingest.stop()
  postgres.stop()
  clickhouse.stop()

  const results = await Promise.all(projects.map((project) => measure(project.id)))
  const { spans: allSpans, ...expected } = results[0]!
  console.log('\n1. ส่ง trace ชุดเดียวกันให้โปรเจกต์ที่เก็บไม่เท่ากัน ระหว่างนั้นฐานข้อมูลทั้งสองหยุดไปช่วงหนึ่ง\n')
  console.log(
    markdownTable(
      results.map(({ spans, ...numbers }, i) => ({
        'สุ่มเก็บ (%)': BASELINES[i]!,
        trace: count(numbers.traces!),
        คำขอ: count(numbers.requests!),
        ล้มเหลว: count(numbers.failures!),
        'p50 (ms)': numbers.p50!,
        'p95 (ms)': numbers.p95!,
        'span ที่เก็บ': `${count(spans!)} (${Math.round((spans! / allSpans!) * 100)}%)`,
      })),
    ),
  )
  if (expected.traces !== sender.totals.traces)
    problems.push(`ส่ง ${sender.totals.traces} trace แต่นับได้ ${expected.traces}`)
  if (expected.counted !== expected.requests) problems.push('สถิติรายนาทีไม่ตรงกับจำนวนคำขอ')
  for (const { spans: _, ...numbers } of results)
    if (!Bun.deepEquals(numbers, expected)) problems.push('ตัวเลขเปลี่ยนตามนโยบาย sampling')
}

async function memoryIsBounded() {
  const project = await newProject('โหลดสูง', { baselinePercent: 10 })
  const ingest = await startMeasuredIngest({ ...db.env, INGEST_MEMORY_MB: String(MEMORY_LIMIT_MB) })
  const stages = []
  let sent = 0
  for (const rate of RATES) {
    const sender = createSender({ endpoint: ingest.endpoint, apiKeys: [project.secret] })
    const startedAt = Date.now()
    await sender.run(rate, STAGE_SECONDS)
    const { traces, refused } = sender.totals
    sent += traces
    const received = Math.round(traces / ((Date.now() - startedAt) / 1000))
    stages.push({ rate, received, refused, peakMb: await ingest.takePeakMb() })
  }
  await ingest.stop()

  const { traces } = await measure(project.id)
  console.log(`\n2. เพิ่มโหลดเรื่อย ๆ โดยให้ตัวรับถือข้อมูลได้ ${MEMORY_LIMIT_MB} MB\n`)
  console.log(
    markdownTable(
      stages.map(({ rate, received, refused, peakMb }) => ({
        'ตั้งใจส่ง (trace/วินาที)': count(rate),
        'รับได้จริง (trace/วินาที)': count(received),
        ชุดที่ถูกขอให้ส่งใหม่: count(refused),
        'หน่วยความจำสูงสุด (MB)': peakMb,
      })),
    ),
  )
  console.log(`\nส่ง ${count(sent)} trace นับได้ ${count(traces!)}\n`)
  if (traces !== sent) problems.push('ข้อมูลหายหรือซ้ำเมื่อโหลดสูง')
  if (stages.at(-1)!.refused === 0) problems.push('โหลดยังไม่ถึงเพดาน จึงยังพิสูจน์เรื่องหน่วยความจำไม่ได้')
  if (stages.some((stage) => stage.peakMb > PROCESS_CEILING_MB))
    problems.push(`หน่วยความจำเกิน ${PROCESS_CEILING_MB} MB`)
}

try {
  await Promise.all([numbersStayTheSame(), memoryIsBounded()])
} finally {
  await db.drop()
}
for (const problem of problems) console.error(`ไม่ผ่าน: ${problem}`)
if (problems.length === 0) console.log('ผ่านทุกข้อ')
process.exit(problems.length === 0 ? 0 : 1)
