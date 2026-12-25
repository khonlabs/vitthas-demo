import { expect, test } from 'bun:test'
import { mkdtemp, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readEnv } from './env'
import { createSealer, ensureSecret, readSecret } from './secret'

test('ค่าว่างใช้ค่าตั้งต้น และค่าที่ผิดบอกชื่อตัวแปร', () => {
  expect(readEnv({ RETENTION_DAYS: '' }).RETENTION_DAYS).toBe(30)
  expect(() => readEnv({ RETENTION_DAYS: 'x' })).toThrow('RETENTION_DAYS')
})

test('secret ถูกสุ่มครั้งเดียว และอ่านได้เฉพาะเจ้าของไฟล์', async () => {
  const env = { SECRET_FILE: join(await mkdtemp(join(tmpdir(), 'vitthas-')), 'data/secret') }
  await expect(readSecret(env)).rejects.toThrow('migrate')
  await Promise.all([ensureSecret(env), ensureSecret(env)])
  const first = await readSecret(env)
  await ensureSecret(env)
  expect(await readSecret(env)).toBe(first)
  expect(first).toHaveLength(43)
  expect((await stat(env.SECRET_FILE)).mode & 0o777).toBe(0o600)
})

test('ค่าที่เข้ารหัสเปิดได้ด้วย secret เดิมเท่านั้น', async () => {
  const sealer = await createSealer('a'.repeat(32))
  const sealed = await sealer.seal('sk-ant-กุญแจ')
  expect(sealed).not.toContain('sk-ant')
  expect(await sealer.open(sealed)).toBe('sk-ant-กุญแจ')
  await expect((await createSealer('b'.repeat(32))).open(sealed)).rejects.toThrow()
})
