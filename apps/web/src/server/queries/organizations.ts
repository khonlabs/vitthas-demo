import type { Member, Organization, OrganizationRole } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { and, eq } from 'drizzle-orm'
import { LastOwnerError, NotFoundError } from '../errors'
import type { Transaction } from './accounts'

const { organization, organizationMember, user } = schema

export const listOrganizations = (db: Database, userId: string): Promise<Organization[]> =>
  db
    .select({ id: organization.id, name: organization.name, role: organizationMember.role })
    .from(organizationMember)
    .innerJoin(organization, eq(organization.id, organizationMember.organizationId))
    .where(eq(organizationMember.userId, userId))
    .orderBy(organizationMember.createdAt)

export async function listMembers(db: Database, organizationId: string): Promise<Member[]> {
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, member: organizationMember })
    .from(organizationMember)
    .innerJoin(user, eq(user.id, organizationMember.userId))
    .where(eq(organizationMember.organizationId, organizationId))
    .orderBy(organizationMember.createdAt)
  return rows.map(({ member, ...person }) => ({
    ...person,
    role: member.role,
    joinedAt: member.createdAt.getTime(),
  }))
}

type Membership = { organizationId: string; userId: string }

const isMembership = ({ organizationId, userId }: Membership) =>
  and(eq(organizationMember.organizationId, organizationId), eq(organizationMember.userId, userId))

/**
 * Changes a member as long as at least one owner is left. Otherwise nobody could manage the organization.
 * Locks the organization's row, so two owners demoting each other at once can't both succeed.
 */
const keepingAnOwner = (
  db: Database,
  { organizationId }: Membership,
  change: (tx: Transaction) => Promise<unknown[]>,
) =>
  db.transaction(async (tx) => {
    await tx.select().from(organization).where(eq(organization.id, organizationId)).for('update')
    if ((await change(tx)).length === 0) throw new NotFoundError()
    const owners = await tx.$count(
      organizationMember,
      and(eq(organizationMember.organizationId, organizationId), eq(organizationMember.role, 'owner')),
    )
    if (owners === 0) throw new LastOwnerError()
  })

/** The account stays, so that person keeps their other organizations and can be invited back without a new one. */
export const removeMember = (db: Database, membership: Membership) =>
  keepingAnOwner(db, membership, (tx) =>
    tx
      .delete(organizationMember)
      .where(isMembership(membership))
      .returning({ userId: organizationMember.userId }),
  )

export const setMemberRole = (db: Database, membership: Membership, role: OrganizationRole) =>
  keepingAnOwner(db, membership, (tx) =>
    tx
      .update(organizationMember)
      .set({ role })
      .where(isMembership(membership))
      .returning({ userId: organizationMember.userId }),
  )
