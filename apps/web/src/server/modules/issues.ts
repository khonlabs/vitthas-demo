import {
  ExplanationStateSchema,
  IssueSchema,
  ScopeQuerySchema,
  UpdateIssueStatusInputSchema,
} from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { NotFoundError } from '../errors'
import { guards } from '../guards'
import { explanationOf, requestExplanation } from '../queries/explanations'
import { listIssues, setIssueStatus } from '../queries/issues'

const IssueParamsSchema = z.object({ project: z.string(), issue: z.uuid() })

/** Every kind of issue the worker finds, both errors and speed */
export const issues = (context: Context) => {
  const { postgres } = context
  return new Elysia({ name: 'issues', prefix: '/projects/:project/issues' })
    .use(guards(context))
    .get(
      '/',
      { project: true, query: ScopeQuerySchema.pick({ service: true }), response: z.array(IssueSchema) },
      ({ project, query }) => listIssues(postgres, project.id, query),
    )
    .get(
      '/:issue',
      { project: true, params: IssueParamsSchema, response: IssueSchema },
      async ({ project, params }) => {
        const [issue] = await listIssues(postgres, project.id, { id: params.issue })
        if (!issue) throw new NotFoundError()
        return issue
      },
    )
    .patch(
      '/:issue',
      { project: true, params: IssueParamsSchema, body: UpdateIssueStatusInputSchema },
      async ({ project, params, body, user, status }) => {
        const which = eq(schema.issue.id, params.issue)
        const change = { status: body.status, userId: user.id }
        if (!(await setIssueStatus(postgres, project.id, which, change))) throw new NotFoundError()
        return status(204)
      },
    )
    .get(
      '/:issue/explanation',
      { project: true, params: IssueParamsSchema, response: ExplanationStateSchema },
      ({ project, params }) => explanationOf(context, project.id, params.issue),
    )
    .post(
      '/:issue/explanation',
      { project: true, params: IssueParamsSchema, response: ExplanationStateSchema },
      async ({ project, params, user }) => {
        await requestExplanation(context, project.id, params.issue, user.id)
        return explanationOf(context, project.id, params.issue)
      },
    )
}
