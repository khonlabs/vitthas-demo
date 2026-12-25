import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Env } from './env'

type SecretEnv = Pick<Env, 'VITTHAS_SECRET' | 'SECRET_FILE'>

/** อ่าน secret หลักของระบบ ใช้ลงนาม cookie และเข้ารหัสค่าลับในฐานข้อมูล */
export async function readSecret({ VITTHAS_SECRET, SECRET_FILE }: SecretEnv) {
  if (VITTHAS_SECRET) return VITTHAS_SECRET
  try {
    return (await readFile(SECRET_FILE, 'utf8')).trim()
  } catch (cause) {
    throw new Error(`ไม่พบ secret ที่ ${SECRET_FILE} ให้รัน migrate ก่อน หรือกำหนด VITTHAS_SECRET`, { cause })
  }
}

/** สุ่ม secret ในการติดตั้งครั้งแรก ผู้ใช้จึงไม่ต้องสร้างเอง ครั้งต่อไปใช้ค่าเดิมเสมอ */
export async function ensureSecret(env: SecretEnv) {
  if (env.VITTHAS_SECRET) return
  await mkdir(dirname(env.SECRET_FILE), { recursive: true })
  try {
    // wx ไม่เขียนทับไฟล์เดิม แม้เริ่มพร้อมกันสองตัว
    await writeFile(env.SECRET_FILE, randomBytes(32).toString('base64url'), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
}

const IV_BYTES = 12

/** เข้ารหัสค่าลับที่ต้องอ่านกลับมาใช้ เช่น API key ของ AI และรหัส SMTP (AES-256-GCM) */
export async function createSealer(secret: string) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'HKDF', false, [
    'deriveKey',
  ])
  const key = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(),
      info: new TextEncoder().encode('vitthas/seal/v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return {
    async seal(text: string) {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
      const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        new TextEncoder().encode(text),
      )
      return Buffer.concat([iv, new Uint8Array(encrypted)]).toString('base64url')
    },
    async open(sealed: string) {
      const bytes = new Uint8Array(Buffer.from(sealed, 'base64url'))
      const iv = bytes.subarray(0, IV_BYTES)
      const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, bytes.subarray(IV_BYTES))
      return new TextDecoder().decode(decrypted)
    },
  }
}
export type Sealer = Awaited<ReturnType<typeof createSealer>>
