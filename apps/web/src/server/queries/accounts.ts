import type { NewAccountInput, ProfileInput, UserRole } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { hashPassword } from 'better-auth/crypto'
import { eq, sql } from 'drizzle-orm'
import { EmailTakenError, OwnerExistsError } from '../errors'

const { account, user } = schema

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** เลขประจำการล็อกนี้ ห้ามซ้ำกับล็อกอื่นในฐานข้อมูลเดียวกัน */
const OWNER_LOCK = 7_301

/** งานที่นับจำนวนเจ้าของก่อนแก้ต้องทำทีละงาน ไม่อย่างนั้นสองงานพร้อมกันเห็นจำนวนเดิมทั้งคู่ */
export const lockOwners = (tx: Transaction) => tx.execute(sql`select pg_advisory_xact_lock(${OWNER_LOCK})`)

export const hasOwner = async (db: Pick<Database, 'query'>) =>
  (await db.query.user.findFirst({ columns: { id: true } })) !== undefined

type NewAccount = Omit<NewAccountInput, 'password'> & { passwordHash: string; role: UserRole }

/** บัญชีที่เข้าสู่ระบบด้วยอีเมลและรหัสผ่านได้ อีเมลเป็นตัวเล็กเพราะ Better Auth ค้นด้วยตัวเล็ก */
export async function insertAccount(tx: Transaction, { name, email, passwordHash, role }: NewAccount) {
  const [created] = await tx
    .insert(user)
    .values({ name, email: email.toLowerCase(), role })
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

/** สร้างบัญชีแรกของระบบ เปิดหน้าติดตั้งพร้อมกันสองคนจะมีคนเดียวที่ได้เป็นเจ้าของ */
export async function createOwner(db: Database, { name, email, password }: NewAccountInput) {
  const passwordHash = await hashPassword(password)
  await db.transaction(async (tx) => {
    await lockOwners(tx)
    if (await hasOwner(tx)) throw new OwnerExistsError()
    await insertAccount(tx, { name, email, passwordHash, role: 'owner' })
  })
}

export async function updateProfile(db: Database, userId: string, { name, email }: ProfileInput) {
  const taken = await db.query.user.findFirst({ where: { email: email.toLowerCase(), id: { ne: userId } } })
  if (taken) throw new EmailTakenError()
  await db.update(user).set({ name, email: email.toLowerCase() }).where(eq(user.id, userId))
}
