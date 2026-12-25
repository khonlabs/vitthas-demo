import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { treaty } from '@elysia/eden'
import type { OrganizationRole } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { createLogger } from '@vitthas/runtime'
import { createTestDatabases, TEST_SECRET } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { type App, createApp } from './app'
import { createAuth } from './auth'

/* Creates an organization, invites people, lets them join and manage each other, while outsiders see nothing. */

const PASSWORD = 'correct-horse-battery'
const OWNER = { name: 'Tak', email: 'tak@example.com', password: PASSWORD, organization: 'Backend' }

const AI = { provider: 'anthropic', model: 'any', apiKey: 'any', baseUrl: '' } as const

let db: Awaited<ReturnType<typeof createTestDatabases>>
let app: App

/** One person with the web app open, remembering their own cookies. */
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
/** In a different organization than the first two. */
const stranger = visitor()
/** The installation's first organization. */
let backend: string

const at = (who: ReturnType<typeof visitor>, organization = backend) =>
  who.api().organizations({ organization })
const add = async (email: string, role: OrganizationRole = 'member') =>
  (await at(owner).invitations.post({ email, role })).data!
const memberId = async (email: string) =>
  (await at(owner).members.get()).data!.find((member) => member.email === email)!.id
const accept = (who: ReturnType<typeof visitor>, token: string, name: string) =>
  who.post(`/invitations/${token}/accept`, { name, password: PASSWORD })

beforeAll(async () => {
  db = await createTestDatabases()
  app = createApp({
    ...db,
    auth: createAuth(db.postgres, { secret: TEST_SECRET }),
    log: createLogger('test'),
    ingestEndpoint: () => '',
  })
  expect((await owner.post('/setup', OWNER)).status).toBe(200)
  backend = (await owner.api().organizations.get()).data![0]!.id
})
afterAll(() => db.drop())

describe('invitations', () => {
  test('adding an email gives a link, and a friend who opens it and picks a name and password is in', async () => {
    const { token } = await add('Mali@Example.com')
    expect((await mali.api().invitations({ token }).get()).data).toEqual({
      email: 'mali@example.com',
      role: 'member',
      invitedBy: 'Tak',
      organization: { id: backend, name: 'Backend' },
      hasAccount: false,
    })
    expect((await accept(mali, token, 'Mali')).status).toBe(200)
    expect(await mali.user()).toMatchObject({ name: 'Mali', email: 'mali@example.com', isAdmin: false })
    expect((await mali.api().organizations.get()).data).toEqual([
      { id: backend, name: 'Backend', role: 'member' },
    ])
    expect((await at(owner).invitations.get()).data).toEqual([])
  })

  test('the same link can be copied again from the pending list, although the database has no link', async () => {
    const { token } = await add('nok@example.com')
    expect((await at(owner).invitations.get()).data).toMatchObject([{ email: 'nok@example.com', token }])
    expect(JSON.stringify(await db.postgres.select().from(schema.invitation))).not.toContain(token)
  })

  test('one link creates one account even when clicked twice at once, and an edited link does not work', async () => {
    const { token } = await add('nok@example.com')
    const forged = `${token.slice(0, -4)}AAAA`
    for (const invalid of [forged, 'nope'])
      expect((await mali.api().invitations({ token: invalid }).get()).status).toBe(410)
    const statuses = await Promise.all([1, 2].map(async () => (await accept(visitor(), token, 'Nok')).status))
    expect(statuses.toSorted((a, b) => a - b)).toEqual([200, 410])
    expect((await mali.api().invitations({ token }).get()).status).toBe(410)
  })

  test('inviting the same email again keeps the link and changes the role, and a revoked link stops working', async () => {
    const [first, second] = [await add('ploy@example.com'), await add('ploy@example.com', 'owner')]
    expect(second.token).toBe(first.token)
    const { data: pending } = await at(owner).invitations.get()
    expect(pending).toMatchObject([{ email: 'ploy@example.com', role: 'owner' }])
    expect((await at(owner).invitations({ invitation: first.id }).delete()).status).toBe(204)
    expect((await mali.api().invitations({ token: first.token }).get()).status).toBe(410)
  })

  test('an expired invitation does not work, and someone already in the organization cannot be invited', async () => {
    const { token } = await add('late@example.com')
    await db.postgres
      .update(schema.invitation)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.invitation.email, 'late@example.com'))
    const late = await accept(visitor(), token, 'Late')
    expect([late.status, await late.json()]).toMatchObject([410, { detail: expect.any(String) }])
    expect((await at(owner).invitations.post({ email: 'MALI@example.com', role: 'member' })).status).toBe(409)
  })

  test('someone with an account joins a second organization with it, and cannot use a link made for someone else', async () => {
    const { data: created } = await owner.api().organizations.post({ name: 'Side project' })
    const side = at(owner, created!.id)
    const { data: invited } = await side.invitations.post({ email: 'mali@example.com', role: 'member' })
    const link = (who: typeof mali) => who.api().invitations({ token: invited!.token })
    expect((await link(visitor()).get()).data).toMatchObject({ hasAccount: true })

    expect((await accept(visitor(), invited!.token, 'Fake')).status).toBe(409)
    expect((await link(owner).join.post()).status).toBe(403)
    expect((await link(mali).join.post()).status).toBe(204)
    expect((await mali.api().organizations.get()).data?.map(({ name }) => name)).toEqual([
      'Backend',
      'Side project',
    ])
    expect((await side.delete()).status).toBe(204)
    expect((await mali.api().organizations.get()).data).toHaveLength(1)
  })
})

describe('outsiders', () => {
  test('cannot see or touch anything in another organization, even if they know the project name', async () => {
    const { token } = await add('stranger@example.com')
    await accept(stranger, token, 'Stranger')
    const { data: own } = await stranger.api().organizations.post({ name: 'Elsewhere' })
    await at(owner)
      .members({ member: await memberId('stranger@example.com') })
      .delete()

    await at(owner).projects.post({ name: 'Secret' })
    await at(stranger, own!.id).projects.post({ name: 'Mine' })
    expect((await stranger.api().projects.get()).data?.map(({ slug }) => slug)).toEqual(['mine'])
    const { data: summaries } = await at(stranger, own!.id).summaries.get({ query: {} })
    expect(summaries?.map(({ slug }) => slug)).toEqual(['mine'])

    const secret = stranger.api().projects({ project: 'secret' })
    const backendAs = at(stranger)
    const refused = await Promise.all([
      secret.activity.get(),
      secret.connection.get(),
      secret.overview.get({ query: {} }),
      secret.errors.get({ query: {} }),
      secret.issues.get({ query: {} }),
      secret.deploys.get({ query: {} }),
      secret.sampling.get(),
      secret.alerts.get(),
      secret['api-keys'].post({ name: 'x' }),
      secret.patch({ name: 'x' }),
      secret.delete(),
      backendAs.members.get(),
      backendAs.invitations.get(),
      backendAs.invitations.post({ email: 'x@example.com', role: 'owner' }),
      backendAs.projects.post({ name: 'x' }),
      backendAs['sample-project'].post(),
      backendAs.summaries.get({ query: {} }),
      backendAs.ai.get(),
      backendAs.ai.put(AI),
      backendAs.ai.delete(),
      backendAs.patch({ name: 'x' }),
      backendAs.delete(),
    ])
    expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 404))
    expect((await owner.api().projects({ project: 'secret' }).delete()).status).toBe(204)
  })

  test('the admin cannot see an organization they are not in either', async () => {
    expect(await owner.user()).toMatchObject({ isAdmin: true })
    expect((await owner.api().projects({ project: 'mine' }).connection.get()).status).toBe(404)
    expect((await owner.api().projects.get()).data).toEqual([])
  })

  test("an owner cannot reset a member's password, because it also opens other organizations", async () => {
    const { data: own } = await stranger.api().organizations.get()
    expect(own).toMatchObject([{ name: 'Elsewhere', role: 'owner' }])
    const mali = stranger.api().users({ user: await memberId('mali@example.com') })
    const reset = await mali['password-reset'].post()
    expect(reset.status).toBe(403)
  })
})

describe('roles', () => {
  test('a member sees the member list and creates projects, but cannot invite, change roles, remove people or edit the organization', async () => {
    const member = await memberId(OWNER.email)
    expect((await at(mali).members.get()).data?.map(({ name }) => name)).toEqual(['Tak', 'Mali', 'Nok'])
    const refused = await Promise.all([
      at(mali).invitations.get(),
      at(mali).invitations.post({ email: 'x@example.com', role: 'owner' }),
      at(mali).members({ member }).patch({ role: 'member' }),
      at(mali).members({ member }).delete(),
      at(mali).ai.get(),
      at(mali).ai.put(AI),
      at(mali).ai.delete(),
      at(mali).patch({ name: 'x' }),
      at(mali).delete(),
    ])
    expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 403))
    expect((await at(visitor()).members.get()).status).toBe(401)
  })

  test('a member cannot delete a project, but can delete sample data and rename projects', async () => {
    const { data: project } = await at(mali).projects.post({ name: 'Shop' })
    const shop = mali.api().projects({ project: project!.slug })
    expect((await shop.delete()).status).toBe(403)
    expect((await shop.patch({ name: 'New shop' })).status).toBe(204)
    expect((await owner.api().projects.get()).data).toMatchObject([{ slug: 'shop', name: 'New shop' }])
    expect((await owner.api().projects({ project: 'shop' }).delete()).status).toBe(204)

    // Two clicks at once create one set of sample data
    const [one, two] = await Promise.all([1, 2].map(() => at(mali)['sample-project'].post()))
    const samples = (await owner.api().projects.get()).data!
    expect(samples).toMatchObject([{ sample: 'preparing' }])
    expect([one!.data!.slug, two!.data!.slug]).toContain(samples[0]!.slug)
    expect((await mali.api().projects({ project: samples[0]!.slug }).delete()).status).toBe(204)
  })

  test('an organization always keeps at least one owner, even when two demote each other at once', async () => {
    const [tak, malee] = [await memberId(OWNER.email), await memberId('mali@example.com')]
    const setRole = (who: typeof owner, member: string, role: OrganizationRole) =>
      at(who).members({ member }).patch({ role })
    expect((await setRole(owner, tak, 'member')).status).toBe(409)
    expect((await at(owner).members({ member: tak }).delete()).status).toBe(409)

    expect((await setRole(owner, malee, 'owner')).status).toBe(204)
    const replies = await Promise.all([setRole(owner, malee, 'member'), setRole(mali, tak, 'member')])
    expect(replies.filter(({ status }) => status === 204)).toHaveLength(1)
    const { data: members } = await at(owner).members.get()
    expect(members?.filter(({ role }) => role === 'owner')).toHaveLength(1)

    // Restore the roles for the next test
    const { organizationMember } = schema
    await db.postgres
      .update(organizationMember)
      .set({ role: 'owner' })
      .where(eq(organizationMember.userId, tak))
    await db.postgres
      .update(organizationMember)
      .set({ role: 'member' })
      .where(eq(organizationMember.userId, malee))
  })

  test('a removed member loses the organization right away, but keeps the account and can be invited back', async () => {
    const nok = visitor()
    await nok.signIn('nok@example.com')
    expect((await at(nok).members.get()).status).toBe(200)
    const remove = at(owner).members({ member: await memberId('nok@example.com') })
    expect((await remove.delete()).status).toBe(204)
    expect((await at(nok).members.get()).status).toBe(404)
    expect((await nok.api().organizations.get()).data).toEqual([])

    const { token } = await add('nok@example.com')
    expect((await nok.api().invitations({ token }).join.post()).status).toBe(204)
    expect((await at(nok).members.get()).status).toBe(200)
  })

  test('a member can leave the organization', async () => {
    const nok = visitor()
    await nok.signIn('nok@example.com')
    const { id } = (await nok.user())!
    expect((await at(nok).members({ member: id }).delete()).status).toBe(204)
    expect((await nok.api().organizations.get()).data).toEqual([])
  })
})

describe('your own account', () => {
  test('the name and email can be changed, but not to an email someone else uses', async () => {
    expect((await mali.api().account.patch({ name: 'Mali S.', email: 'Mali.S@example.com' })).status).toBe(
      204,
    )
    expect(await mali.user()).toMatchObject({ name: 'Mali S.', email: 'mali.s@example.com' })
    expect((await mali.api().account.patch({ name: 'Mali', email: OWNER.email })).status).toBe(409)
  })

  test('after a password change this device stays signed in and other devices have to sign in again', async () => {
    const other = visitor()
    await other.signIn('mali.s@example.com')
    const change = (currentPassword: string) =>
      mali.post('/account/password', { currentPassword, newPassword: 'brand-new-password' })
    const wrong = await change('not-the-password')
    expect([wrong.status, await wrong.json()]).toMatchObject([
      400,
      { detail: 'Your current password is wrong.' },
    ])
    expect((await change(PASSWORD)).status).toBe(200)
    expect(await mali.user()).toMatchObject({ name: 'Mali S.' })
    expect(await other.user()).toBeNull()
  })

  test('a reset link works once, replaces the previous link and signs out every device', async () => {
    const user = await memberId('mali.s@example.com')
    const create = async () => (await owner.api().users({ user })['password-reset'].post()).data!.token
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
