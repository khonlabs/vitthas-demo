import { createHash, randomBytes } from 'node:crypto'
import type { Database } from './client'
import { apiKey } from './schema'

const PREFIX = 'vt_'

/** ฐานข้อมูลเก็บเฉพาะค่านี้ ผู้ที่อ่านฐานข้อมูลได้จึงเอา key ไปส่งข้อมูลไม่ได้ */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

type NewApiKey = { projectId: string; name: string; createdBy?: string }

/** `secret` มีให้เห็นครั้งนี้ครั้งเดียว อ่านจากฐานข้อมูลภายหลังไม่ได้ */
export async function createApiKey(db: Pick<Database, 'insert'>, key: NewApiKey) {
  const secret = PREFIX + randomBytes(24).toString('base64url')
  const [created] = await db
    .insert(apiKey)
    .values({ ...key, prefix: secret.slice(0, PREFIX.length + 5), keyHash: hashToken(secret) })
    .returning()
  return { ...created!, secret }
}
