import type { NewAccountInput, ProfileInput, SetupInput } from '@vitthas/contracts'
import { createOrganization, type Database, schema } from '@vitthas/postgres'
import { hashPassword } from 'better-auth/crypto'
import { eq, sql } from 'drizzle-orm'
import { AlreadySetUpError, EmailTakenError } from '../errors'

const { account, user } = schema

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** The number of this lock. No other lock in the same database may use it. */
const SETUP_LOCK = 7_301

export const isSetUp = async (db: Pick<Database, 'query'>) =>
  (await db.query.user.findFirst({ columns: { id: true } })) !== undefined

type NewAccount = Omit<NewAccountInput, 'password'> & { passwordHash: string; isAdmin?: boolean }

/** An account that signs in with email and password. The email is lowercase because Better Auth looks it up that way. */
export async function insertAccount(tx: Transaction, { email, passwordHash, ...input }: NewAccount) {
  const [created] = await tx
    .insert(user)
    .values({ ...input, email: email.toLowerCase() })
    .onConflictDoNothing({ target: user.email })
    .returning({ id: user.id })
  if (!created) throw new EmailTakenError()
  await tx.insert(account).values({
    userId: created.id,
    accountId: created.id,
    providerId: 'credential',
    password: passwordHash,
  })
  return created.id
}

/** The first account becomes the admin and gets an organization to start with. If two people open setup at once, only one gets it. */
export async function setUp(db: Database, { organization, password, ...input }: SetupInput) {
  const passwordHash = await hashPassword(password)
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SETUP_LOCK})`)
    if (await isSetUp(tx)) throw new AlreadySetUpError()
    const ownerId = await insertAccount(tx, { ...input, passwordHash, isAdmin: true })
    await createOrganization(tx, { name: organization, ownerId })
  })
}

export async function updateProfile(db: Database, userId: string, { name, email }: ProfileInput) {
  const taken = await db.query.user.findFirst({ where: { email: email.toLowerCase(), id: { ne: userId } } })
  if (taken) throw new EmailTakenError()
  await db.update(user).set({ name, email: email.toLowerCase() }).where(eq(user.id, userId))
}
