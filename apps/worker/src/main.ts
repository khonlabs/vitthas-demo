import { connectClickHouse } from '@vitthas/clickhouse'
import { connectPostgres, createSettings } from '@vitthas/postgres'
import {
  clickHouseOptions,
  createLogger,
  createSealer,
  onShutdown,
  parseEnv,
  readEnv,
  readSecret,
} from '@vitthas/runtime'
import { z } from 'zod'
import { deliverNotifications } from './jobs/deliver-notifications'
import { detectDeployments } from './jobs/detect-deployments'
import { detectIssues } from './jobs/detect-issues'
import { evaluateAlerts } from './jobs/evaluate-alerts'
import { explainIssues } from './jobs/explain-issues'
import { groupErrors } from './jobs/group-errors'
import { prepareSamples } from './jobs/prepare-samples'
import { removeDeletedTelemetry } from './jobs/remove-deleted-telemetry'
import { startScheduler } from './scheduler'

/** ที่อยู่ของ `ingest` เมื่อมองจาก process นี้ ต่างจาก PUBLIC_INGEST_URL ที่แสดงให้ผู้ใช้ */
const WorkerEnvSchema = z.object({ INGEST_URL: z.url().default('http://localhost:4318') })

const log = createLogger('worker')
const env = readEnv()
const postgres = connectPostgres(env.DATABASE_URL, { max: 4 })
const clickhouse = connectClickHouse(clickHouseOptions(env))
const settings = createSettings(postgres, await createSealer(await readSecret(env)))

const { INGEST_URL } = parseEnv(WorkerEnvSchema)
const jobs = [
  detectDeployments,
  groupErrors,
  detectIssues,
  evaluateAlerts,
  deliverNotifications,
  explainIssues,
  prepareSamples(INGEST_URL),
  removeDeletedTelemetry,
]
const scheduler = startScheduler(jobs, { postgres, clickhouse, settings, log, publicUrl: env.PUBLIC_URL })
log.info('เริ่มงานเบื้องหลัง', { jobs: jobs.map((job) => job.name) })

onShutdown(log, async () => {
  await scheduler.stop()
  await Promise.all([postgres.close(), clickhouse.close()])
})
