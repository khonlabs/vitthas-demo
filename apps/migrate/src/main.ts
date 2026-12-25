import { join } from 'node:path'
import { connectClickHouse } from '@vitthas/clickhouse'
import { migrateClickHouse } from '@vitthas/clickhouse/migrate'
import { connectPostgres } from '@vitthas/postgres'
import { migratePostgres } from '@vitthas/postgres/migrate'
import { clickHouseOptions, createLogger, ensureSecret, readEnv } from '@vitthas/runtime'

/** The same place in the repository and in the Docker image */
const PACKAGES = join(import.meta.dir, '../../../packages')

const log = createLogger('migrate')
const env = readEnv()
await ensureSecret(env)

const postgres = connectPostgres(env.DATABASE_URL, { max: 1 })
await migratePostgres(postgres, join(PACKAGES, 'postgres/migrations'))
await postgres.close()

const clickhouse = connectClickHouse(clickHouseOptions(env))
const applied = await migrateClickHouse(clickhouse.client, join(PACKAGES, 'clickhouse/migrations'), {
  days: env.RETENTION_DAYS,
  metricDays: env.METRIC_RETENTION_DAYS,
})
await clickhouse.close()

log.info('Databases are ready', { clickhouse: applied })
