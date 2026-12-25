import { type ClickHouse, connectClickHouse } from '@vitthas/clickhouse'
import { connectPostgres, type Database } from '@vitthas/postgres'
import { clickHouseOptions, createLogger, type Logger, parseEnv, readEnv, readSecret } from '@vitthas/runtime'
import { z } from 'zod'
import { type Auth, createAuth } from './auth'

/** สิ่งที่ทุก module ของ API ใช้ร่วมกัน เทสต์ส่งฐานข้อมูลของตัวเองเข้ามาแทนได้ */
export type Context = { postgres: Database; clickhouse: ClickHouse; auth: Auth; log: Logger }

const WebEnvSchema = z.object({
  /** ที่อยู่ที่ผู้ใช้เปิด จำเป็นเมื่ออยู่หลัง HTTPS เพื่อให้ cookie เป็นแบบ Secure */
  PUBLIC_URL: z.url().optional(),
})

export async function connectContext(): Promise<Context> {
  const env = readEnv()
  const { PUBLIC_URL } = parseEnv(WebEnvSchema)
  const postgres = connectPostgres(env.DATABASE_URL)
  return {
    postgres,
    clickhouse: connectClickHouse(clickHouseOptions(env)),
    auth: createAuth(postgres, { secret: await readSecret(env), publicUrl: PUBLIC_URL }),
    log: createLogger('web'),
  }
}
