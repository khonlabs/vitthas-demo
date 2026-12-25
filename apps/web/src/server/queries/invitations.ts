import { createHmac, timingSafeEqual } from 'node:crypto'
import type {
  AcceptInvitationInput,
  CurrentUser,
  Invitation,
  InvitationPreview,
  InviteInput,
} from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { hashPassword } from 'better-auth/crypto'
import { and, eq, gt } from 'drizzle-orm'
import type { Auth } from '../auth'
import { AlreadyMemberError, LinkExpiredError, NotFoundError, WrongAccountError } from '../errors'
import { insertAccount, type Transaction } from './accounts'

const { invitation, organization, organizationMember, user } = schema

const INVITATION_AGE_MS = 7 * 24 * 60 * 60_000
const ID_BYTES = 16

type Stores = { postgres: Database; auth: Auth }

/*
 * A link is the invitation ID followed by a signature from VITTHAS_SECRET.
 * So owners can copy the same link at any time, and nothing in the database can stand in for a link.
 */

const signatureOf = (secret: string, id: Buffer) =>
  createHmac('sha256', secret).update('invitation').update(id).digest()

function tokenOf(secret: string, invitationId: string) {
  const id = Buffer.from(invitationId.replaceAll('-', ''), 'hex')
  return Buffer.concat([id, signatureOf(secret, id)]).toString('base64url')
}

function invitationIdOf(secret: string, token: string) {
  const bytes = Buffer.from(token, 'base64url')
  const id = bytes.subarray(0, ID_BYTES)
  const expected = signatureOf(secret, id)
  const signature = bytes.subarray(ID_BYTES)
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected))
    throw new LinkExpiredError()
  return id.toString('hex')
}

const secretOf = async (auth: Auth) => (await auth.$context).secret

const isPending = () => gt(invitation.expiresAt, new Date())

const toInvitation = (
  { id, email, role, expiresAt }: typeof invitation.$inferSelect,
  secret: string,
): Invitation => ({ id, email, role, token: tokenOf(secret, id), expiresAt: expiresAt.getTime() })

export async function listInvitations(
  { postgres, auth }: Stores,
  organizationId: string,
): Promise<Invitation[]> {
  const secret = await secretOf(auth)
  const rows = await postgres
    .select()
    .from(invitation)
    .where(and(eq(invitation.organizationId, organizationId), isPending()))
    .orderBy(invitation.createdAt)
  return rows.map((row) => toInvitation(row, secret))
}

type NewInvitation = InviteInput & { organizationId: string; createdBy: string }

/** Inviting the same email again extends it and changes the role. A link that was already sent still works. */
export async function invite(
  { postgres, auth }: Stores,
  { organizationId, role, createdBy, ...input }: NewInvitation,
): Promise<Invitation> {
  const email = input.email.toLowerCase()
  const joined = await postgres.query.organizationMember.findFirst({
    where: { organizationId, user: { email } },
  })
  if (joined) throw new AlreadyMemberError()
  const terms = { role, createdBy, expiresAt: new Date(Date.now() + INVITATION_AGE_MS) }
  const [created] = await postgres
    .insert(invitation)
    .values({ organizationId, email, ...terms })
    .onConflictDoUpdate({ target: [invitation.organizationId, invitation.email], set: terms })
    .returning()
  return toInvitation(created!, await secretOf(auth))
}

export async function revokeInvitation(db: Database, organizationId: string, id: string) {
  const revoked = await db
    .delete(invitation)
    .where(and(eq(invitation.id, id), eq(invitation.organizationId, organizationId)))
    .returning({ id: invitation.id })
  if (revoked.length === 0) throw new NotFoundError()
}

export async function previewInvitation(
  { postgres, auth }: Stores,
  token: string,
): Promise<InvitationPreview> {
  const id = invitationIdOf(await secretOf(auth), token)
  const [found] = await postgres
    .select({
      email: invitation.email,
      role: invitation.role,
      organization: { id: organization.id, name: organization.name },
      invitedBy: user.name,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .leftJoin(user, eq(user.id, invitation.createdBy))
    .where(and(eq(invitation.id, id), isPending()))
  if (!found) throw new LinkExpiredError()
  const account = await postgres.query.user.findFirst({ where: { email: found.email } })
  return { ...found, hasAccount: account !== undefined }
}

/** Two clicks at once have one effect, because the second one waits and then finds the invitation used. */
async function useInvitation(tx: Transaction, id: string) {
  const [used] = await tx
    .delete(invitation)
    .where(and(eq(invitation.id, id), isPending()))
    .returning()
  if (!used) throw new LinkExpiredError()
  return used
}

const join = (tx: Transaction, { organizationId, role }: typeof invitation.$inferSelect, userId: string) =>
  tx.insert(organizationMember).values({ organizationId, userId, role }).onConflictDoNothing()

/** People without an account get one and join in a single step. Returns the email to sign in with. */
export async function acceptWithNewAccount(
  { postgres, auth }: Stores,
  token: string,
  { name, password }: AcceptInvitationInput,
) {
  const id = invitationIdOf(await secretOf(auth), token)
  const passwordHash = await hashPassword(password)
  return postgres.transaction(async (tx) => {
    const used = await useInvitation(tx, id)
    const { email } = used
    await join(tx, used, await insertAccount(tx, { name, email, passwordHash }))
    return email
  })
}

/** A link belongs to the email the owner entered, so nobody else who gets it can join. */
export async function acceptAs(
  { postgres, auth }: Stores,
  token: string,
  { id: userId, email }: Pick<CurrentUser, 'id' | 'email'>,
) {
  const id = invitationIdOf(await secretOf(auth), token)
  await postgres.transaction(async (tx) => {
    const used = await useInvitation(tx, id)
    if (used.email !== email) throw new WrongAccountError()
    await join(tx, used, userId)
  })
}
