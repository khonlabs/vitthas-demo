import { connectClickHouse } from '@vitthas/clickhouse'
import { connectPostgres, createSettings } from '@vitthas/postgres'
import {
  clickHouseOptions,
  createLogger,
  createSealer,
  onShutdown,
  readEnv,
  readSecret,
} from '@vitthas/runtime'
import { deliverNotifications } from './jobs/deliver-notifications'
import { detectDeployments } from './jobs/detect-deployments'
import { detectIssues } from './jobs/detect-issues'
import { evaluateAlerts } from './jobs/evaluate-alerts'
import { groupErrors } from './jobs/group-errors'
import { startScheduler } from './scheduler'

const log = createLogger('worker')
const env = readEnv()
const postgres = connectPostgres(env.DATABASE_URL, { max: 4 })
const clickhouse = connectClickHouse(clickHouseOptions(env))
const settings = createSettings(postgres, await createSealer(await readSecret(env)))

const jobs = [detectDeployments, groupErrors, detectIssues, evaluateAlerts, deliverNotifications]
const scheduler = startScheduler(jobs, { postgres, clickhouse, settings, log, publicUrl: env.PUBLIC_URL })
log.info('เริ่มงานเบื้องหลัง', { jobs: jobs.map((job) => job.name) })

onShutdown(log, async () => {
  await scheduler.stop()
  await Promise.all([postgres.close(), clickhouse.close()])
})
