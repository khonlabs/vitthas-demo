import type { Database } from './client'
import { apiKey } from './schema'
import { createToken, hashToken } from './token'

const PREFIX = 'vt_'

type NewApiKey = { projectId: string; name: string; createdBy?: string }

/** `secret` มีให้เห็นครั้งนี้ครั้งเดียว อ่านจากฐานข้อมูลภายหลังไม่ได้ */
export async function createApiKey(db: Pick<Database, 'insert'>, key: NewApiKey) {
  const secret = PREFIX + createToken()
  const [created] = await db
    .insert(apiKey)
    .values({ ...key, prefix: secret.slice(0, PREFIX.length + 5), keyHash: hashToken(secret) })
    .returning()
  return { ...created!, secret }
}
