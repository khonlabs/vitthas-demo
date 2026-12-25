import { type Database, schema } from '@vitthas/postgres'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

const { organizationMember, project } = schema

/* จุดเดียวที่ตัดสินว่าใครเห็นอะไร สมาชิกขององค์กรเห็นทุกโปรเจกต์ในองค์กรนั้น */

const isUuid = (value: string) => z.uuid().safeParse(value).success

export const memberOf = async (db: Database, userId: string, organizationId: string) =>
  isUuid(organizationId)
    ? db.query.organizationMember.findFirst({ where: { userId, organizationId } })
    : undefined

/** โปรเจกต์พร้อมบทบาทของผู้ใช้ในองค์กรที่เป็นเจ้าของโปรเจกต์ */
export async function projectFor(db: Database, userId: string, slug: string) {
  const [found] = await db
    .select({ project, role: organizationMember.role })
    .from(project)
    .innerJoin(
      organizationMember,
      and(
        eq(organizationMember.organizationId, project.organizationId),
        eq(organizationMember.userId, userId),
      ),
    )
    .where(eq(project.slug, slug))
  return found
}
