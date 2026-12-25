import { type ClickHouse, connectClickHouse } from '@vitthas/clickhouse'
import { connectPostgres, createSettings, type Database, type Settings } from '@vitthas/postgres'
import {
  clickHouseOptions,
  createLogger,
  createSealer,
  type Logger,
  parseEnv,
  readEnv,
  readSecret,
} from '@vitthas/runtime'
import { z } from 'zod'
import { type Auth, createAuth } from './auth'

/** What every API module shares. Tests pass in their own databases. */
export type Context = {
  postgres: Database
  clickhouse: ClickHouse
  auth: Auth
  settings: Settings
  log: Logger
  /** The address of the web app behind a reverse proxy. */
  publicUrl?: string
  /** The address of the OTLP receiver that users put in their app. */
  ingestEndpoint: (host: string | null) => string
}

const WebEnvSchema = z.object({
  /** Needed when the OTLP receiver has a different domain than the web app, such as behind a reverse proxy. */
  PUBLIC_INGEST_URL: z.url().optional(),
  INGEST_PORT: z.coerce.number().int().default(4318),
})

type IngestAddress = { port: number; publicUrl?: string }

/** Both run on the same machine, so the address that opens the web app also receives traces. Only the port differs. */
export const createIngestEndpoint =
  ({ port, publicUrl }: IngestAddress) =>
  (host: string | null) =>
    publicUrl ?? `http://${host ? new URL(`http://${host}`).hostname : 'localhost'}:${port}`

export async function connectContext(): Promise<Context> {
  const env = readEnv()
  const { PUBLIC_INGEST_URL, INGEST_PORT } = parseEnv(WebEnvSchema)
  const secret = await readSecret(env)
  const postgres = connectPostgres(env.DATABASE_URL)
  return {
    postgres,
    clickhouse: connectClickHouse(clickHouseOptions(env)),
    auth: createAuth(postgres, { secret, publicUrl: env.PUBLIC_URL }),
    settings: createSettings(postgres, await createSealer(secret)),
    log: createLogger('web'),
    publicUrl: env.PUBLIC_URL,
    ingestEndpoint: createIngestEndpoint({ port: INGEST_PORT, publicUrl: PUBLIC_INGEST_URL }),
  }
}
