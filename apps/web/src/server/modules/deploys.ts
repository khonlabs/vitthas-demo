import { DeployDetailSchema, InsightSchema, ScopeQuerySchema } from '@vitthas/contracts'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { NotFoundError } from '../errors'
import { guards } from '../guards'
import { deployDetailOf, listDeployDetails } from '../queries/deploys'
import { insightsOf } from '../queries/insights'
import { windowOf } from '../queries/window'

/** What a deploy did to the requests that pass through its service. */
export const deploys = (context: Context) =>
  new Elysia({ name: 'deploys', prefix: '/projects/:project' })
    .use(guards(context))
    .get(
      '/insights',
      { project: true, query: ScopeQuerySchema, response: z.array(InsightSchema) },
      ({ project, query }) =>
        insightsOf(context, project.id, { from: windowOf(query.range).from, service: query.service }),
    )
    .get(
      '/deploys',
      {
        project: true,
        query: ScopeQuerySchema.pick({ service: true }),
        response: z.array(DeployDetailSchema),
      },
      ({ project, query }) => listDeployDetails(context, project.id, query.service),
    )
    .get(
      '/deploys/:deploy',
      {
        project: true,
        params: z.object({ project: z.string(), deploy: z.uuid() }),
        response: DeployDetailSchema,
      },
      async ({ project, params }) => {
        const detail = await deployDetailOf(context, project.id, params.deploy)
        if (!detail) throw new NotFoundError()
        return detail
      },
    )
