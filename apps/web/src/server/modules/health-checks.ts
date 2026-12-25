import { healthChecksOf } from '@vitthas/clickhouse'
import { HealthCheckRouteSchema, HealthCheckSettingsSchema } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { guards } from '../guards'

/** Long enough for checks that only run a few times a day. */
const PREVIEW_MS = 24 * 60 * 60_000

/** Which requests are health checks. Every number that is read afterwards follows it, also for the past. */
export const healthChecks = (context: Context) => {
  const { postgres, clickhouse } = context
  return new Elysia({ name: 'health-checks', prefix: '/projects/:project/health-checks' })
    .use(guards(context))
    .get('/', { project: true, response: HealthCheckSettingsSchema }, ({ project }) => ({
      paths: project.healthCheckPaths,
    }))
    .put('/', { project: true, body: HealthCheckSettingsSchema }, async ({ project, body, status }) => {
      await postgres
        .update(schema.project)
        .set({ healthCheckPaths: body.paths })
        .where(eq(schema.project.id, project.id))
      return status(204)
    })
    .post(
      '/preview',
      { project: true, body: HealthCheckSettingsSchema, response: z.array(HealthCheckRouteSchema) },
      ({ project, body }) =>
        healthChecksOf(
          clickhouse,
          { id: project.id, healthCheckPaths: body.paths },
          { from: Date.now() - PREVIEW_MS },
        ),
    )
}
