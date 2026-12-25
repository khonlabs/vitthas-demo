import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import { schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import { createTestDatabases, TEST_SECRET } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { type App, createApp } from './app'
import { createAuth } from './auth'

/* เจ้าของเชิญคน คนที่ได้รับเชิญเข้าร่วม แล้วจัดการกันจนครบวงจร */

const PASSWORD = 'correct-horse-battery'
const OWNER = { name: 'Tak', email: 'tak@example.com', password: PASSWORD }

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App

/** คนหนึ่งคนที่เปิดเว็บอยู่ จำ cookie ของตัวเอง */
function visitor() {
  let cookie = ''
  const send = async (method: string, path: string, body?: unknown) => {
    const response = await app.fetch(
      new Request(`http://localhost/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    )
    const received = response.headers.getSetCookie().map((value) => value.split(';')[0]!)
    if (received.length > 0) cookie = received.join('; ')
    return response
  }
  return {
    post: (path: string, body: unknown) => send('POST', path, body),
    signIn: (email: string, password = PASSWORD) => send('POST', '/auth/sign-in/email', { email, password }),
    api: () => treaty(app, { headers: { cookie }, parseDate: false }).api,
    user: async () =>
      (await treaty(app, { headers: { cookie }, parseDate: false }).api.session.get()).data?.user,
  }
}

const owner = visitor()
const mali = visitor()

const inviteLink = async (email: string, role: 'owner' | 'member' = 'member') =>
  (await owner.api().members.invitations.post({ email, role })).data!.token
const memberId = async (email: string) =>
  (await owner.api().members.get()).data!.find((member) => member.email === email)!.id

beforeAll(async () => {
  db = await createTestDatabases()
  app = createApp({
    ...db,
    auth: createAuth(db.postgres, { secret: TEST_SECRET }),
    log: createLogger('test'),
    ingestEndpoint: () => '',
  })
  expect((await owner.post('/setup', OWNER)).status).toBe(200)
})
afterAll(() => db.drop())

describe('คำเชิญ', () => {
  test('เปิดลิงก์แล้วเห็นว่าใครชวน ตั้งชื่อกับรหัสผ่าน แล้วเข้าใช้งานได้ทันที', async () => {
    const token = await inviteLink('Mali@Example.com')
    expect((await mali.api().invitations({ token }).get()).data).toEqual({
      email: 'mali@example.com',
      role: 'member',
      invitedBy: 'Tak',
    })
    expect(
      (await mali.post(`/invitations/${token}/accept`, { name: 'Mali', password: PASSWORD })).status,
    ).toBe(200)
    expect(await mali.user()).toMatchObject({ name: 'Mali', email: 'mali@example.com', role: 'member' })
    expect((await owner.api().members.invitations.get()).data).toEqual([])
  })

  test('ลิงก์หนึ่งสร้างได้บัญชีเดียว แม้กดพร้อมกันสองคน และฐานข้อมูลไม่มีลิงก์จริง', async () => {
    const token = await inviteLink('nok@example.com')
    expect(JSON.stringify(await db.postgres.select().from(schema.invitation))).not.toContain(token)
    const accept = () => visitor().post(`/invitations/${token}/accept`, { name: 'Nok', password: PASSWORD })
    const statuses = (await Promise.all([accept(), accept()])).map((response) => response.status)
    expect(statuses.sort()).toEqual([200, 410])
    expect((await mali.api().invitations({ token }).get()).status).toBe(410)
  })

  test('เชิญอีเมลเดิมซ้ำ ลิงก์เก่าใช้ไม่ได้ และคำเชิญที่รออยู่มีรายการเดียว', async () => {
    const [first, second] = [
      await inviteLink('ploy@example.com'),
      await inviteLink('ploy@example.com', 'owner'),
    ]
    expect((await mali.api().invitations({ token: first }).get()).status).toBe(410)
    expect((await mali.api().invitations({ token: second }).get()).data?.role).toBe('owner')
    const { data: pending } = await owner.api().members.invitations.get()
    expect(pending).toMatchObject([{ email: 'ploy@example.com', role: 'owner' }])

    expect((await owner.api().members.invitations({ invitation: pending![0]!.id }).delete()).status).toBe(204)
    expect((await mali.api().invitations({ token: second }).get()).status).toBe(410)
  })

  test('หมดอายุแล้วใช้ไม่ได้ และเชิญคนที่มีบัญชีอยู่แล้วไม่ได้', async () => {
    const token = await inviteLink('late@example.com')
    await db.postgres
      .update(schema.invitation)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.invitation.email, 'late@example.com'))
    const late = await visitor().post(`/invitations/${token}/accept`, { name: 'Late', password: PASSWORD })
    expect([late.status, await late.json()]).toMatchObject([410, { detail: expect.any(String) }])
    const again = await owner.api().members.invitations.post({ email: 'MALI@example.com', role: 'member' })
    expect(again.status).toBe(409)
  })
})

describe('สิทธิ์', () => {
  test('สมาชิกเห็นรายชื่อทีม แต่เชิญ เปลี่ยนบทบาท หรือนำคนออกไม่ได้', async () => {
    const id = await memberId(OWNER.email)
    const api = mali.api()
    expect((await api.members.get()).data?.map((member) => member.name)).toEqual(['Tak', 'Mali', 'Nok'])
    const refused = await Promise.all([
      api.members.invitations.get(),
      api.members.invitations.post({ email: 'x@example.com', role: 'owner' }),
      api.members({ member: id }).patch({ role: 'member' }),
      api.members({ member: id }).delete(),
      api.members({ member: id })['password-reset'].post(),
    ])
    expect(refused.map(({ status }) => status)).toEqual([403, 403, 403, 403, 403])
    expect((await visitor().api().members.get()).status).toBe(401)
  })

  test('สมาชิกลบโปรเจกต์ของทีมไม่ได้ แต่ลบข้อมูลตัวอย่างและเปลี่ยนชื่อได้', async () => {
    const { data: project } = await owner.api().projects.post({ name: 'Shop' })
    const shop = (who: typeof owner) => who.api().projects({ project: project!.slug })
    expect((await shop(mali).delete()).status).toBe(403)
    expect((await shop(mali).patch({ name: 'ร้านใหม่' })).status).toBe(204)
    expect((await owner.api().projects.get()).data).toMatchObject([{ slug: 'shop', name: 'ร้านใหม่' }])
    await db.postgres.update(schema.project).set({ sample: 'ready' })
    expect((await shop(mali).delete()).status).toBe(204)
    expect((await owner.api().projects.get()).data).toEqual([])
  })

  test('ระบบเหลือเจ้าของอย่างน้อยหนึ่งคนเสมอ แม้สองคนลดบทบาทของกันพร้อมกัน', async () => {
    const [tak, malee] = [await memberId(OWNER.email), await memberId('mali@example.com')]
    const setRole = (member: string, role: 'owner' | 'member') =>
      owner.api().members({ member }).patch({ role })
    expect((await setRole(tak, 'member')).status).toBe(409)
    expect((await owner.api().members({ member: tak }).delete()).status).toBe(409)

    expect((await setRole(malee, 'owner')).status).toBe(204)
    const statuses = await Promise.all([
      owner.api().members({ member: malee }).patch({ role: 'member' }),
      mali.api().members({ member: tak }).patch({ role: 'member' }),
    ])
    expect(statuses.filter(({ status }) => status === 204)).toHaveLength(1)
    expect(await db.postgres.$count(schema.user, eq(schema.user.role, 'owner'))).toBe(1)
    await db.postgres.update(schema.user).set({ role: 'owner' }).where(eq(schema.user.id, tak))
    await db.postgres.update(schema.user).set({ role: 'member' }).where(eq(schema.user.id, malee))
  })

  test('นำคนออกแล้วเครื่องที่คนนั้นเปิดอยู่ใช้ต่อไม่ได้ทันที', async () => {
    const nok = visitor()
    await nok.signIn('nok@example.com')
    expect(await nok.user()).toMatchObject({ name: 'Nok' })
    expect(
      (
        await owner
          .api()
          .members({ member: await memberId('nok@example.com') })
          .delete()
      ).status,
    ).toBe(204)
    expect(await nok.user()).toBeNull()
    expect((await nok.signIn('nok@example.com')).status).toBe(401)
  })
})

describe('บัญชีของตัวเอง', () => {
  test('แก้ชื่อและอีเมลได้ แต่ใช้อีเมลของคนอื่นไม่ได้', async () => {
    expect((await mali.api().account.patch({ name: 'Mali S.', email: 'Mali.S@example.com' })).status).toBe(
      204,
    )
    expect(await mali.user()).toMatchObject({ name: 'Mali S.', email: 'mali.s@example.com' })
    expect((await mali.api().account.patch({ name: 'Mali', email: OWNER.email })).status).toBe(409)
  })

  test('เปลี่ยนรหัสผ่านแล้วเครื่องนี้ใช้ต่อได้ เครื่องอื่นต้องเข้าใหม่', async () => {
    const other = visitor()
    await other.signIn('mali.s@example.com')
    const change = (currentPassword: string) =>
      mali.post('/account/password', { currentPassword, newPassword: 'brand-new-password' })
    const wrong = await change('not-the-password')
    expect([wrong.status, await wrong.json()]).toMatchObject([400, { detail: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' }])
    expect((await change(PASSWORD)).status).toBe(200)
    expect(await mali.user()).toMatchObject({ name: 'Mali S.' })
    expect(await other.user()).toBeNull()
  })

  test('ลิงก์ตั้งรหัสผ่านใหม่ใช้ได้ครั้งเดียว ลิงก์ก่อนหน้าใช้ไม่ได้ และทุกเครื่องต้องเข้าใหม่', async () => {
    const member = await memberId('mali.s@example.com')
    const create = async () => (await owner.api().members({ member })['password-reset'].post()).data!.token
    const [old, token] = [await create(), await create()]
    expect(JSON.stringify(await db.postgres.select().from(schema.verification))).not.toContain(token)
    const phone = visitor()
    expect((await phone.api()['password-resets']({ token: old }).get()).status).toBe(410)
    expect((await phone.api()['password-resets']({ token }).get()).data).toMatchObject({ name: 'Mali S.' })

    expect((await phone.post(`/password-resets/${token}`, { password: 'short' })).status).toBe(422)
    expect((await phone.post(`/password-resets/${token}`, { password: PASSWORD })).status).toBe(200)
    expect(await phone.user()).toMatchObject({ name: 'Mali S.' })
    expect(await mali.user()).toBeNull()
    expect((await phone.post(`/password-resets/${token}`, { password: PASSWORD })).status).toBe(410)
  })
})
