import type { Database } from './client'
import { organization, organizationMember } from './schema'

type NewOrganization = { name: string; ownerId: string }

/** Nobody can reach an organization without an owner, so both are created together or not at all */
export const createOrganization = (db: Pick<Database, 'transaction'>, { name, ownerId }: NewOrganization) =>
  db.transaction(async (tx) => {
    const [created] = await tx.insert(organization).values({ name }).returning()
    await tx
      .insert(organizationMember)
      .values({ organizationId: created!.id, userId: ownerId, role: 'owner' })
    return created!
  })
