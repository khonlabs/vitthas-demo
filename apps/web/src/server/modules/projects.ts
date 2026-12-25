import { ProjectActivitySchema, ProjectSchema, RenameProjectInputSchema } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { OwnerOnlyError } from '../errors'
import { guards } from '../guards'
import { activityOf, listCatalog } from '../queries/catalog'

export const projects = (context: Context) =>
  new Elysia({ name: 'projects', prefix: '/projects' })
    .use(guards(context))
    /** The projects of every organization the user is in. */
    .get('/', { user: true, response: z.array(ProjectSchema) }, async ({ user }) => {
      const rows = await context.postgres.query.project.findMany({
        where: { organization: { members: { userId: user.id } } },
        orderBy: { createdAt: 'asc' },
      })
      const catalog = await listCatalog(
        context.clickhouse,
        rows.map(({ id }) => id),
      )
      return rows.map(({ id, organizationId, slug, name, sample }) => ({
        id,
        organizationId,
        slug,
        name,
        sample,
        ...catalog.of(id),
      }))
    })
    .get('/:project/activity', { project: true, response: ProjectActivitySchema }, ({ project }) =>
      activityOf(context.clickhouse, project.id),
    )
    .patch(
      '/:project',
      { project: true, body: RenameProjectInputSchema },
      async ({ project, body, status }) => {
        await context.postgres.update(schema.project).set(body).where(eq(schema.project.id, project.id))
        return status(204)
      },
    )
    .delete('/:project', { project: true }, async ({ project, role, status }) => {
      // Everyone loses the data, so only owners can do this, except for sample data, which can always be created again
      if (!project.sample && role !== 'owner') throw new OwnerOnlyError()
      await context.postgres.delete(schema.project).where(eq(schema.project.id, project.id))
      return status(204)
    })
