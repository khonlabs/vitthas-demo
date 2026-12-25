import type { Database } from './client'
import { organization, organizationMember } from './schema'

type NewOrganization = { name: string; ownerId: string }

/** องค์กรที่ไม่มีเจ้าของไม่มีใครเข้าถึงได้ จึงสร้างพร้อมกันหรือไม่สร้างเลย */
export const createOrganization = (db: Pick<Database, 'transaction'>, { name, ownerId }: NewOrganization) =>
  db.transaction(async (tx) => {
    const [created] = await tx.insert(organization).values({ name }).returning()
    await tx
      .insert(organizationMember)
      .values({ organizationId: created!.id, userId: ownerId, role: 'owner' })
    return created!
  })
