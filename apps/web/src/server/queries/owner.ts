import type { NewAccountInput } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { hashPassword } from 'better-auth/crypto'
import { sql } from 'drizzle-orm'
import { OwnerExistsError } from '../errors'

const { account, user } = schema

/** เลขประจำการล็อกนี้ ห้ามซ้ำกับล็อกอื่นในฐานข้อมูลเดียวกัน */
const OWNER_LOCK = 7_301

export const hasOwner = async (db: Pick<Database, 'query'>) =>
  (await db.query.user.findFirst({ columns: { id: true } })) !== undefined

/** สร้างบัญชีแรกของระบบ เปิดหน้าติดตั้งพร้อมกันสองคนจะมีคนเดียวที่ได้เป็นเจ้าของ */
export async function createOwner(db: Database, { name, email, password }: NewAccountInput) {
  const passwordHash = await hashPassword(password)
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${OWNER_LOCK})`)
    if (await hasOwner(tx)) throw new OwnerExistsError()
    const [owner] = await tx
      .insert(user)
      .values({ name, email: email.toLowerCase(), role: 'owner' })
      .returning({ id: user.id })
    await tx.insert(account).values({
      userId: owner!.id,
      accountId: owner!.id,
      providerId: 'credential',
      password: passwordHash,
    })
  })
}
