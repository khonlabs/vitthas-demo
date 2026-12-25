import { type Database, schema } from '@vitthas/postgres'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

const { organizationMember, project } = schema

/* The one place that decides who sees what. Members of an organization see all of its projects. */

const isUuid = (value: string) => z.uuid().safeParse(value).success

export const memberOf = async (db: Database, userId: string, organizationId: string) =>
  isUuid(organizationId)
    ? db.query.organizationMember.findFirst({ where: { userId, organizationId } })
    : undefined

/** A project with the user's role in the organization that owns it. */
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
