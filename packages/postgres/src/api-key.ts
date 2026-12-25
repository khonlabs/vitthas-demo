import { createHash, randomBytes } from 'node:crypto'

const PREFIX = 'vt_'

/** ฐานข้อมูลเก็บเฉพาะค่านี้ ผู้ที่อ่านฐานข้อมูลได้จึงเอา key ไปส่งข้อมูลไม่ได้ */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function generateApiKey() {
  const secret = PREFIX + randomBytes(24).toString('base64url')
  return { secret, prefix: secret.slice(0, PREFIX.length + 5), keyHash: hashToken(secret) }
}
