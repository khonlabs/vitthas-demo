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

/** สิ่งที่ทุก module ของ API ใช้ร่วมกัน เทสต์ส่งฐานข้อมูลของตัวเองเข้ามาแทนได้ */
export type Context = {
  postgres: Database
  clickhouse: ClickHouse
  auth: Auth
  settings: Settings
  log: Logger
  /** ที่อยู่ของหน้าเว็บเมื่ออยู่หลัง reverse proxy */
  publicUrl?: string
  /** ที่อยู่ของตัวรับ OTLP ที่ผู้ใช้ต้องนำไปตั้งในแอป */
  ingestEndpoint: (host: string | null) => string
}

const WebEnvSchema = z.object({
  /** ที่อยู่ที่ผู้ใช้เปิด จำเป็นเมื่ออยู่หลัง HTTPS เพื่อให้ cookie เป็นแบบ Secure */
  PUBLIC_URL: z.url().optional(),
  /** จำเป็นเมื่อตัวรับ OTLP อยู่คนละโดเมนกับหน้าเว็บ เช่น อยู่หลัง reverse proxy */
  PUBLIC_INGEST_URL: z.url().optional(),
  INGEST_PORT: z.coerce.number().int().default(4318),
})

type IngestAddress = { port: number; publicUrl?: string }

/** ทั้งสองส่วนรันบนเครื่องเดียวกัน ที่อยู่ที่เปิดหน้าเว็บได้จึงใช้ส่ง trace ได้ด้วย ต่างกันแค่ port */
export const createIngestEndpoint =
  ({ port, publicUrl }: IngestAddress) =>
  (host: string | null) =>
    publicUrl ?? `http://${host ? new URL(`http://${host}`).hostname : 'localhost'}:${port}`

export async function connectContext(): Promise<Context> {
  const env = readEnv()
  const { PUBLIC_URL, PUBLIC_INGEST_URL, INGEST_PORT } = parseEnv(WebEnvSchema)
  const secret = await readSecret(env)
  const postgres = connectPostgres(env.DATABASE_URL)
  return {
    postgres,
    clickhouse: connectClickHouse(clickHouseOptions(env)),
    auth: createAuth(postgres, { secret, publicUrl: PUBLIC_URL }),
    settings: createSettings(postgres, await createSealer(secret)),
    log: createLogger('web'),
    publicUrl: PUBLIC_URL,
    ingestEndpoint: createIngestEndpoint({ port: INGEST_PORT, publicUrl: PUBLIC_INGEST_URL }),
  }
}
