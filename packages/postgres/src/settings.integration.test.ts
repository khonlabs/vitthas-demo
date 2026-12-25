import { afterAll, beforeAll, expect, test } from 'bun:test'
import { createSealer } from '@vitthas/runtime'
import { createTestDatabases } from '@vitthas/testing'
import { z } from 'zod'
import { schema } from './index'
import { createSettings } from './settings'

const Mail = { key: 'mail', schema: z.object({ host: z.string(), password: z.string() }) }

let db: Awaited<ReturnType<typeof createTestDatabases>>

beforeAll(async () => {
  db = await createTestDatabases()
})
afterAll(() => db.drop())

test('ค่าที่บันทึกอ่านกลับได้ แต่อ่านจากฐานข้อมูลตรง ๆ ไม่ออก', async () => {
  expect(await db.settings.read(Mail)).toBeNull()
  await db.settings.save(Mail, { host: 'smtp.example.com', password: 'first' })
  await db.settings.save(Mail, { host: 'smtp.example.com', password: 'รหัสลับ' })
  expect(await db.settings.read(Mail)).toEqual({ host: 'smtp.example.com', password: 'รหัสลับ' })

  const rows = await db.postgres.select().from(schema.instanceSetting)
  expect(rows).toHaveLength(1)
  expect(rows[0]!.value).not.toContain('example')
})

test('เปลี่ยน secret ของระบบแล้วถือว่ายังไม่ได้ตั้ง และตั้งใหม่ได้ทันที', async () => {
  const settings = createSettings(db.postgres, await createSealer('another-secret-another-secret-123'))
  expect(await settings.read(Mail)).toBeNull()
  await settings.save(Mail, { host: 'smtp.example.com', password: 'new' })
  expect(await settings.read(Mail)).toMatchObject({ password: 'new' })
  await settings.remove(Mail)
  expect(await settings.read(Mail)).toBeNull()
})
