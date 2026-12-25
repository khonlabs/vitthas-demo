import { join } from 'node:path'
import { connectClickHouse } from '@vitthas/clickhouse'
import { connectPostgres } from '@vitthas/postgres'
import { clickHouseOptions, createLogger, onShutdown, parseEnv, readEnv } from '@vitthas/runtime'
import { z } from 'zod'
import { createKeyResolver } from './api-keys'
import { createApp, MAX_BODY_BYTES } from './app'
import { reportDeploy } from './deploys'
import { startPipeline } from './pipeline/pipeline'

const IngestEnvSchema = z.object({
  INGEST_PORT: z.coerce.number().int().default(4318),
  INGEST_MEMORY_MB: z.coerce.number().int().min(16).default(256),
  TRACE_IDLE_MS: z.coerce.number().int().min(100).default(3_000),
  TRACE_SERVICE_WAIT_MS: z.coerce.number().int().min(100).default(8_000),
  TRACE_MAX_AGE_MS: z.coerce.number().int().min(1_000).default(60_000),
})

const log = createLogger('ingest')
const env = readEnv()
const options = parseEnv(IngestEnvSchema)

const postgres = connectPostgres(env.DATABASE_URL, { max: 4 })
const clickhouse = connectClickHouse(clickHouseOptions(env))
const keys = createKeyResolver(postgres, log)
const pipeline = startPipeline({
  clickhouse,
  log,
  policyOf: keys.policyOf,
  waits: {
    idleMs: options.TRACE_IDLE_MS,
    serviceWaitMs: options.TRACE_SERVICE_WAIT_MS,
    maxAgeMs: options.TRACE_MAX_AGE_MS,
  },
  maxBytes: options.INGEST_MEMORY_MB * 1024 * 1024,
})

const server = Bun.serve({
  port: options.INGEST_PORT,
  maxRequestBodySize: MAX_BODY_BYTES,
  // SDKs keep the connection open between batches. Closing it too early would cut it just as the SDK starts sending.
  idleTimeout: 60,
  fetch: createApp({
    keys,
    pipeline,
    reportDeploy: (projectId, input) => reportDeploy(postgres, projectId, input),
    // `src` and `dist` are at the same level, so this path works in development and in the image
    sdkDirectory: join(import.meta.dir, '../dist/sdk'),
    log,
  }).fetch,
})
log.info('Ready to receive OTLP', { port: server.port })

onShutdown(log, async () => {
  await server.stop()
  await pipeline.stop()
  await Promise.all([postgres.close(), clickhouse.close()])
})
