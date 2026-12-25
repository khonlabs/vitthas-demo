import {
  CreatedProjectSchema,
  CreateProjectInputSchema,
  ProjectActivitySchema,
  ProjectSchema,
} from '@vitthas/contracts'
import { createProject } from '@vitthas/postgres'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { guards } from '../guards'
import { activityOf, listCatalog } from '../queries/catalog'
import { toApiKey } from './connection'

export const projects = (context: Context) =>
  new Elysia({ name: 'projects', prefix: '/projects' })
    .use(guards(context))
    .get('/', { user: true, response: z.array(ProjectSchema) }, async () => {
      const [rows, catalog] = await Promise.all([
        context.postgres.query.project.findMany({ orderBy: { createdAt: 'asc' } }),
        listCatalog(context.clickhouse),
      ])
      return rows.map(({ id, slug, name, isSample }) => ({ id, slug, name, isSample, ...catalog.of(id) }))
    })
    .post(
      '/',
      { user: true, body: CreateProjectInputSchema, response: CreatedProjectSchema },
      async ({ body, user }) => {
        const { project, apiKey } = await createProject(context.postgres, { ...body, createdBy: user.id })
        return {
          slug: project.slug,
          name: project.name,
          apiKey: { ...toApiKey(apiKey), secret: apiKey.secret },
        }
      },
    )
    .get('/:project/activity', { project: true, response: ProjectActivitySchema }, ({ project }) =>
      activityOf(context.clickhouse, project.id),
    )
