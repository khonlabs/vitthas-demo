import {
  CreatedProjectSchema,
  CreatedSampleSchema,
  CreateProjectInputSchema,
  ProjectActivitySchema,
  ProjectSchema,
  ProjectSummarySchema,
  RenameProjectInputSchema,
  SAMPLE_PROJECT,
  ScopeQuerySchema,
} from '@vitthas/contracts'
import { createProject, recreateSampleProject, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { OwnerOnlyError } from '../errors'
import { guards } from '../guards'
import { activityOf, listCatalog } from '../queries/catalog'
import { summariesOfProjects } from '../queries/summaries'
import { toApiKey } from './connection'

export const projects = (context: Context) =>
  new Elysia({ name: 'projects', prefix: '/projects' })
    .use(guards(context))
    .get('/', { user: true, response: z.array(ProjectSchema) }, async () => {
      const [rows, catalog] = await Promise.all([
        context.postgres.query.project.findMany({ orderBy: { createdAt: 'asc' } }),
        listCatalog(context.clickhouse),
      ])
      return rows.map(({ id, slug, name, sample }) => ({ id, slug, name, sample, ...catalog.of(id) }))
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
    .post('/sample', { user: true, response: CreatedSampleSchema }, async () => {
      const { project } = await recreateSampleProject(context.postgres, {
        name: SAMPLE_PROJECT,
        sample: 'preparing',
      })
      return { slug: project.slug }
    })
    .get(
      '/summaries',
      { user: true, query: ScopeQuerySchema.pick({ range: true }), response: z.array(ProjectSummarySchema) },
      ({ query }) => summariesOfProjects(context, query.range),
    )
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
    .delete('/:project', { project: true }, async ({ project, user, status }) => {
      // ข้อมูลของทุกคนหายไปด้วย จึงให้เจ้าของเท่านั้น ยกเว้นข้อมูลตัวอย่างที่สร้างใหม่ได้เสมอ
      if (!project.sample && user.role !== 'owner') throw new OwnerOnlyError()
      await context.postgres.delete(schema.project).where(eq(schema.project.id, project.id))
      return status(204)
    })
