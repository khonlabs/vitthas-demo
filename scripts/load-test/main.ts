/**
 * Proves two things about the receiver with real databases. Run `bun run infra` first. Takes about a minute.
 *
 *   1. The numbers do not change whatever share of traces is kept, even when data arrives at different times, twice, or while a database is down.
 *   2. Memory has a ceiling. When it cannot keep up, it asks senders to send again instead of growing.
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
/** For the whole process: about 100 MB for the program, the data it holds and garbage waiting to be collected. Without a ceiling this load uses over 1 GB. */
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

/** The values shown in the UI, calculated exactly, so a difference of one request is visible */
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
    BASELINES.map((baselinePercent) => newProject(`Keep ${baselinePercent}%`, { baselinePercent })),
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
  // PostgreSQL is down for longer than the receiver remembers API keys
  const outages = Bun.sleep(3_000).then(() =>
    Promise.all([postgres.outage(35_000), clickhouse.outage(15_000)]),
  )
  await Promise.all([sender.run(50, 40), outages])
  await ingest.stop()
  postgres.stop()
  clickhouse.stop()

  const results = await Promise.all(projects.map((project) => measure(project.id)))
  const { spans: allSpans, ...expected } = results[0]!
  console.log(
    '\n1. The same traces go to projects that keep different shares, while both databases are down for a time\n',
  )
  console.log(
    markdownTable(
      results.map(({ spans, ...numbers }, i) => ({
        'Kept (%)': BASELINES[i]!,
        trace: count(numbers.traces!),
        Requests: count(numbers.requests!),
        Failed: count(numbers.failures!),
        'p50 (ms)': numbers.p50!,
        'p95 (ms)': numbers.p95!,
        'Spans kept': `${count(spans!)} (${Math.round((spans! / allSpans!) * 100)}%)`,
      })),
    ),
  )
  if (expected.traces !== sender.totals.traces)
    problems.push(`Sent ${sender.totals.traces} traces but counted ${expected.traces}`)
  if (expected.counted !== expected.requests)
    problems.push('The per-minute stats do not match the number of requests')
  for (const { spans: _, ...numbers } of results)
    if (!Bun.deepEquals(numbers, expected)) problems.push('The numbers change with the sampling policy')
}

async function memoryIsBounded() {
  const project = await newProject('High load', { baselinePercent: 10 })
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
  console.log(`\n2. The load keeps rising while the receiver may hold ${MEMORY_LIMIT_MB} MB\n`)
  console.log(
    markdownTable(
      stages.map(({ rate, received, refused, peakMb }) => ({
        'Target (traces/s)': count(rate),
        'Accepted (traces/s)': count(received),
        'Batches asked to send again': count(refused),
        'Peak memory (MB)': peakMb,
      })),
    ),
  )
  console.log(`\nSent ${count(sent)} traces and counted ${count(traces!)}\n`)
  if (traces !== sent) problems.push('Data was lost or duplicated under high load')
  if (stages.at(-1)!.refused === 0)
    problems.push('The load never reached the limit, so nothing is proven about memory yet')
  if (stages.some((stage) => stage.peakMb > PROCESS_CEILING_MB))
    problems.push(`Memory went above ${PROCESS_CEILING_MB} MB`)
}

try {
  await Promise.all([numbersStayTheSame(), memoryIsBounded()])
} finally {
  await db.drop()
}
for (const problem of problems) console.error(`Failed: ${problem}`)
if (problems.length === 0) console.log('Everything passed')
process.exit(problems.length === 0 ? 0 : 1)
