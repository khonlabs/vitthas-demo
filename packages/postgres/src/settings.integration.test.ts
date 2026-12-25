import { afterAll, beforeAll, expect, test } from 'bun:test'
import { createSealer } from '@vitthas/runtime'
import { createTestDatabases } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { schema } from './index'
import { createSettings } from './settings'

const Mail = {
  scope: 'instance',
  key: 'mail',
  schema: z.object({ host: z.string(), password: z.string() }),
} as const
const Bot = { scope: 'organization', key: 'bot', schema: z.object({ token: z.string() }) } as const

let db: Awaited<ReturnType<typeof createTestDatabases>>

beforeAll(async () => {
  db = await createTestDatabases()
})
afterAll(() => db.drop())

async function createOrganization(name: string) {
  const [row] = await db.postgres.insert(schema.organization).values({ name }).returning()
  return row!.id
}

test('a saved value can be read back, but not from the database itself', async () => {
  expect(await db.settings.read(Mail)).toBeNull()
  await db.settings.save(Mail, { host: 'smtp.example.com', password: 'first' })
  await db.settings.save(Mail, { host: 'smtp.example.com', password: 'secret' })
  expect(await db.settings.read(Mail)).toEqual({ host: 'smtp.example.com', password: 'secret' })

  const rows = await db.postgres.select().from(schema.setting)
  expect(rows).toHaveLength(1)
  expect(rows[0]!.value).not.toContain('example')
})

test('after the instance secret changes a value counts as not set and can be saved again', async () => {
  const settings = createSettings(db.postgres, await createSealer('another-secret-another-secret-123'))
  expect(await settings.read(Mail)).toBeNull()
  await settings.save(Mail, { host: 'smtp.example.com', password: 'new' })
  expect(await settings.read(Mail)).toMatchObject({ password: 'new' })
  await settings.remove(Mail)
  expect(await settings.read(Mail)).toBeNull()
})

test('organizations never read, change or remove the setting of another one', async () => {
  const [first, second] = [await createOrganization('First'), await createOrganization('Second')]
  await db.settings.of(first).save(Bot, { token: 'first' })
  expect(await db.settings.of(second).read(Bot)).toBeNull()

  await db.settings.of(second).save(Bot, { token: 'second' })
  await db.settings.of(second).save(Bot, { token: 'changed' })
  expect(await db.settings.of(first).read(Bot)).toEqual({ token: 'first' })
  await db.settings.of(second).remove(Bot)
  expect(await db.settings.of(first).read(Bot)).toEqual({ token: 'first' })

  await db.postgres.delete(schema.organization).where(eq(schema.organization.id, first))
  expect(await db.postgres.$count(schema.setting)).toBe(0)
})
