/**
 * Finds how many traces per second one ingest takes without refusing or falling behind, with the Docker image users install.
 * Raises the load step by step until it cannot keep up, then starts over to see whether the result repeats.
 *
 *   bun run eval:capacity
 */
import { cpus } from 'node:os'
import { join } from 'node:path'
import { connectClickHouse } from '@vitthas/clickhouse'
import { connectPostgres } from '@vitthas/postgres'
import { createTestProject } from '@vitthas/testing'
import { $ } from 'bun'
import { containerUsage, keepOnCpus } from '../lib/containers'
import { saveResults } from '../lib/results'
import type { SenderMessage, SendRequest, SendResult } from './sender'

const RATES = [500, 1_000, 2_000, 3_000, 4_000, 5_000, 6_000, 8_000]
const REPEATS = 3
const SECONDS = 20
const SENDERS = 2
/** Not the CPUs of ingest and ClickHouse in compose.yml. */
const SENDER_CPUS = `2-${cpus().length - 1}`
/** Ingest waits up to 8 seconds for services that have not sent their part yet. Much longer than that means work is piling up. */
const MAX_LAG_MS = 15_000

const PORTS = { INGEST_PORT: '14318', CLICKHOUSE_PORT: '18123', POSTGRES_PORT: '15432' }
const PROJECT = 'vitthas-capacity'
const ROOT = join(import.meta.dir, '../..')
const compose = (...args: string[]) =>
  $`docker compose --project-name ${PROJECT} --file docker-compose.yml --file docker-compose.override.yml --file evaluation/capacity/compose.yml ${args}`
    .cwd(ROOT)
    .env({ ...process.env, ...PORTS })
    .quiet()

export type Step = {
  attempt: number
  /** The rate we meant to send. */
  target: number
  /** The rate ingest accepted. */
  tracesPerSecond: number
  spansPerSecond: number
  refused: number
  /** From the last batch sent until everything can be read from the database. null means it never caught up. */
  lagMs: number | null
  keptUp: boolean
  responseP99Ms: number
  ingestCpu: number
  clickhouseCpu: number
  ingestMemoryMb: number
}

const nextMessage = (worker: Worker) =>
  new Promise<SenderMessage>((resolve, reject) => {
    worker.onmessage = ({ data }) => resolve(data)
    worker.onerror = reject
  })

async function sendFrom(workers: Worker[], request: SendRequest, onStart: () => Promise<void>) {
  const share = { ...request, tracesPerSecond: request.tracesPerSecond / workers.length }
  await Promise.all(
    workers.map((worker) => {
      const ready = nextMessage(worker)
      worker.postMessage(share)
      return ready
    }),
  )
  await onStart()
  const results = await Promise.all(
    workers.map((worker) => {
      const finished = nextMessage(worker)
      worker.postMessage('start')
      return finished
    }),
  )
  return results.flatMap((message) => ('result' in message ? [message.result] : []))
}

const sum = (results: SendResult[], field: 'traces' | 'spans' | 'refused') =>
  results.reduce((total, result) => total + result[field], 0)

async function climb(attempt: number): Promise<Step[]> {
  await compose('up', '--detach', '--wait', 'ingest')
  const postgres = connectPostgres(`postgres://vitthas:vitthas@localhost:${PORTS.POSTGRES_PORT}/vitthas`)
  const clickhouse = connectClickHouse({
    url: `http://localhost:${PORTS.CLICKHOUSE_PORT}`,
    username: 'vitthas',
    password: 'vitthas',
    database: 'vitthas',
  })
  const workers = Array.from({ length: SENDERS }, () => new Worker(new URL('./sender.ts', import.meta.url)))
  const { project, apiKey } = await createTestProject(postgres, 'Capacity')
  const stored = async () => {
    const query = `SELECT countIf(is_root)::UInt32 AS traces FROM requests WHERE project_id = '${project.id}'`
    const result = await clickhouse.client.query({ query, format: 'JSONEachRow' })
    const [row] = await result.json<{ traces: number }>()
    return row!.traces
  }
  const containers = { ingest: `${PROJECT}-ingest-1`, clickhouse: `${PROJECT}-clickhouse-1` }
  const usages = () => Promise.all([containerUsage(containers.ingest), containerUsage(containers.clickhouse)])

  const steps: Step[] = []
  let sent = 0
  try {
    for (const rate of [RATES[0]!, ...RATES]) {
      const request = {
        endpoint: `http://localhost:${PORTS.INGEST_PORT}`,
        apiKey: apiKey.secret,
        tracesPerSecond: rate,
        seconds: SECONDS,
      }
      let before = await usages()
      let startedAt = 0
      const results = await sendFrom(workers, request, async () => {
        before = await usages()
        startedAt = performance.now()
      })
      const finishedAt = performance.now()
      const elapsedMs = finishedAt - startedAt
      const after = await usages()
      sent += sum(results, 'traces')
      let lagMs: number | null = null
      while (lagMs === null && performance.now() - finishedAt < 2 * MAX_LAG_MS) {
        if ((await stored()) >= sent) lagMs = performance.now() - finishedAt
        else await Bun.sleep(100)
      }
      const latencies = results.flatMap((result) => result.latenciesMs).toSorted((a, b) => a - b)
      const refused = sum(results, 'refused')
      const keptUp = refused === 0 && lagMs !== null && lagMs <= MAX_LAG_MS
      steps.push({
        attempt,
        target: rate,
        tracesPerSecond: Math.round((sum(results, 'traces') * 1000) / elapsedMs),
        spansPerSecond: Math.round((sum(results, 'spans') * 1000) / elapsedMs),
        refused,
        lagMs,
        keptUp,
        responseP99Ms: latencies[Math.floor(latencies.length * 0.99)]!,
        ingestCpu: (after[0].cpuMs - before[0]!.cpuMs) / elapsedMs,
        clickhouseCpu: (after[1].cpuMs - before[1]!.cpuMs) / elapsedMs,
        ingestMemoryMb: after[0].memoryMb,
      })
      const { tracesPerSecond, ingestCpu } = steps.at(-1)!
      console.log(
        `Attempt ${attempt}: ${rate} traces/s, accepted ${tracesPerSecond}, refused ${refused}, CPU ${Math.round(ingestCpu * 100)}%, caught up in ${lagMs ? Math.round(lagMs) : '-'} ms`,
      )
      if (!keptUp) break
    }
  } finally {
    for (const worker of workers) worker.terminate()
    await Promise.all([postgres.close(), clickhouse.close()])
    await compose('down', '--volumes')
  }
  // The first step runs twice and the first run is dropped, because the process is still cold.
  return steps.slice(1)
}

await keepOnCpus(SENDER_CPUS)
await compose('down', '--volumes')
const steps: Step[] = []
for (let attempt = 1; attempt <= REPEATS; attempt++) {
  steps.push(...(await climb(attempt)))
  await saveResults('capacity', steps)
}
process.exit(0)
