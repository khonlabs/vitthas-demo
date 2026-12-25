import { SamplingPolicySchema, SamplingResultSchema } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import type { Context } from '../context'
import { NotFoundError } from '../errors'
import { guards } from '../guards'
import { previewSampling } from '../queries/sampling'

const { samplingPolicy } = schema

/** The policy ingest uses to decide which traces to keep. It picks up changes within 30 seconds. */
export const sampling = (context: Context) => {
  const { postgres, clickhouse } = context
  return new Elysia({ name: 'sampling', prefix: '/projects/:project/sampling' })
    .use(guards(context))
    .get('/', { project: true, response: SamplingPolicySchema }, async ({ project }) => {
      const policy = await postgres.query.samplingPolicy.findFirst({ where: { projectId: project.id } })
      if (!policy) throw new NotFoundError()
      return policy
    })
    .put('/', { project: true, body: SamplingPolicySchema }, async ({ project, body, status }) => {
      await postgres.update(samplingPolicy).set(body).where(eq(samplingPolicy.projectId, project.id))
      return status(204)
    })
    .post(
      '/preview',
      { project: true, body: SamplingPolicySchema, response: SamplingResultSchema },
      ({ project, body }) => previewSampling(clickhouse, project.id, body),
    )
}
