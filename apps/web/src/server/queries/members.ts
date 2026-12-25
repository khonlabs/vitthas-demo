import type {
  AcceptInvitationInput,
  Invitation,
  InvitationPreview,
  InviteInput,
  Member,
  OneTimeLink,
  UserRole,
} from '@vitthas/contracts'
import { createToken, type Database, hashToken, schema } from '@vitthas/postgres'
import { hashPassword } from 'better-auth/crypto'
import { and, eq, gt, isNull, ne } from 'drizzle-orm'
import { EmailTakenError, LastOwnerError, LinkExpiredError, NotFoundError } from '../errors'
import { insertAccount, lockOwners, type Transaction } from './accounts'

const { invitation, user } = schema

const INVITATION_AGE_MS = 7 * 24 * 60 * 60_000

export async function listMembers(db: Database): Promise<Member[]> {
  const rows = await db.query.user.findMany({ orderBy: { createdAt: 'asc' } })
  return rows.map(({ id, name, email, role, createdAt }) => ({
    id,
    name,
    email,
    role,
    joinedAt: createdAt.getTime(),
  }))
}

/** แก้หรือลบสมาชิกได้ตราบที่ยังเหลือเจ้าของอย่างน้อยหนึ่งคน ไม่อย่างนั้นไม่มีใครจัดการระบบต่อได้ */
const keepingAnOwner = (db: Database, memberId: string, change: (tx: Transaction) => Promise<unknown[]>) =>
  db.transaction(async (tx) => {
    await lockOwners(tx)
    const others = await tx.$count(user, and(eq(user.role, 'owner'), ne(user.id, memberId)))
    const changed = await change(tx)
    if (changed.length === 0) throw new NotFoundError()
    if (others === 0) throw new LastOwnerError()
  })

export const removeMember = (db: Database, memberId: string) =>
  keepingAnOwner(db, memberId, (tx) =>
    tx.delete(user).where(eq(user.id, memberId)).returning({ id: user.id }),
  )

export async function setMemberRole(db: Database, memberId: string, role: UserRole) {
  const change = (tx: Pick<Transaction, 'update'>) =>
    tx.update(user).set({ role }).where(eq(user.id, memberId)).returning({ id: user.id })
  if (role === 'member') return keepingAnOwner(db, memberId, change)
  if ((await change(db)).length === 0) throw new NotFoundError()
}

const isPending = () => and(isNull(invitation.acceptedAt), gt(invitation.expiresAt, new Date()))

export async function listInvitations(db: Database): Promise<Invitation[]> {
  const rows = await db.select().from(invitation).where(isPending()).orderBy(invitation.createdAt)
  return rows.map(({ id, email, role, expiresAt }) => ({ id, email, role, expiresAt: expiresAt.getTime() }))
}

/** เชิญอีเมลเดิมซ้ำได้ลิงก์ใหม่ ส่วนลิงก์เก่าใช้ไม่ได้อีก */
export async function invite(
  db: Database,
  { role, ...input }: InviteInput,
  createdBy: string,
): Promise<OneTimeLink> {
  const email = input.email.toLowerCase()
  const token = createToken()
  const expiresAt = new Date(Date.now() + INVITATION_AGE_MS)
  await db.transaction(async (tx) => {
    if (await tx.query.user.findFirst({ where: { email } })) throw new EmailTakenError()
    await tx.delete(invitation).where(and(eq(invitation.email, email), isNull(invitation.acceptedAt)))
    await tx.insert(invitation).values({ email, role, tokenHash: hashToken(token), expiresAt, createdBy })
  })
  return { token, expiresAt: expiresAt.getTime() }
}

export async function revokeInvitation(db: Database, id: string) {
  const revoked = await db
    .delete(invitation)
    .where(and(eq(invitation.id, id), isNull(invitation.acceptedAt)))
    .returning({ id: invitation.id })
  if (revoked.length === 0) throw new NotFoundError()
}

const byToken = (token: string) => and(eq(invitation.tokenHash, hashToken(token)), isPending())

export async function previewInvitation(db: Database, token: string): Promise<InvitationPreview> {
  const [found] = await db
    .select({ email: invitation.email, role: invitation.role, invitedBy: user.name })
    .from(invitation)
    .leftJoin(user, eq(user.id, invitation.createdBy))
    .where(byToken(token))
  if (!found) throw new LinkExpiredError()
  return found
}

/** กดพร้อมกันสองครั้งได้บัญชีเดียว เพราะครั้งที่สองรอแล้วพบว่าคำเชิญถูกใช้ไปแล้ว */
export async function acceptInvitation(
  db: Database,
  token: string,
  { name, password }: AcceptInvitationInput,
) {
  const passwordHash = await hashPassword(password)
  return db.transaction(async (tx) => {
    const [accepted] = await tx
      .update(invitation)
      .set({ acceptedAt: new Date() })
      .where(byToken(token))
      .returning()
    if (!accepted) throw new LinkExpiredError()
    const { id, email, role } = accepted
    const acceptedBy = await insertAccount(tx, { name, email, passwordHash, role })
    await tx.update(invitation).set({ acceptedBy }).where(eq(invitation.id, id))
    return email
  })
}
