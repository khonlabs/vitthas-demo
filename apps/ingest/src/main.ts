import { join } from 'node:path'
import { connectClickHouse } from '@vitthas/clickhouse'
import { keepEverything } from '@vitthas/core'
import { connectPostgres } from '@vitthas/postgres'
import { clickHouseOptions, createLogger, onShutdown, parseEnv, readEnv } from '@vitthas/runtime'
import { z } from 'zod'
import { createKeyResolver } from './api-keys'
import { createApp, MAX_BODY_BYTES } from './app'
import { reportDeploy } from './deploys'
import { startPipeline } from './pipeline/pipeline'

const IngestEnvSchema = z.object({
  INGEST_PORT: z.coerce.number().int().default(4318),
  TRACE_IDLE_MS: z.coerce.number().int().min(100).default(3_000),
  TRACE_MAX_AGE_MS: z.coerce.number().int().min(1_000).default(60_000),
  TRACE_BUFFER_SPANS: z.coerce.number().int().min(1_000).default(200_000),
})

const log = createLogger('ingest')
const env = readEnv()
const options = parseEnv(IngestEnvSchema)

const postgres = connectPostgres(env.DATABASE_URL, { max: 4 })
const clickhouse = connectClickHouse(clickHouseOptions(env))
const keys = createKeyResolver(postgres)
const pipeline = startPipeline({
  clickhouse,
  log,
  decide: keepEverything,
  policyOf: keys.policyOf,
  buffer: {
    idleMs: options.TRACE_IDLE_MS,
    maxAgeMs: options.TRACE_MAX_AGE_MS,
    maxSpans: options.TRACE_BUFFER_SPANS,
  },
})

const server = Bun.serve({
  port: options.INGEST_PORT,
  maxRequestBodySize: MAX_BODY_BYTES,
  fetch: createApp({
    keys,
    pipeline,
    reportDeploy: (projectId, input) => reportDeploy(postgres, projectId, input),
    // `src` และ `dist` อยู่ระดับเดียวกัน ที่อยู่นี้จึงใช้ได้ทั้งตอนพัฒนาและใน image
    sdkDirectory: join(import.meta.dir, '../dist/sdk'),
    log,
  }).fetch,
})
log.info('พร้อมรับ OTLP', { port: server.port })

onShutdown(log, async () => {
  await server.stop()
  await pipeline.stop()
  await Promise.all([postgres.close(), clickhouse.close()])
})
