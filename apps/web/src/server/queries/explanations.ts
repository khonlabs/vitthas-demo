import { isDeepStrictEqual } from 'node:util'
import { AiSetting, type Evidence, type ExplanationState } from '@vitthas/contracts'
import { schema } from '@vitthas/postgres'
import type { Context } from '../context'
import { AiNotConnectedError, NotFoundError } from '../errors'

const { issueExplanation } = schema

type Stores = Pick<Context, 'postgres' | 'settings'>
type Project = { id: string; organizationId: string }

const connectionOf = ({ settings }: Stores, { organizationId }: Project) =>
  settings.of(organizationId).read(AiSetting)

/** What the evidence is about, ignoring values that move with every new request */
function topicOf(item: Evidence) {
  switch (item.type) {
    case 'metric':
      return [item.metric, item.label]
    case 'deployment':
      return [item.deploy.id]
    case 'span':
      return [item.label]
    case 'repeated_query':
      return [item.statement]
    case 'exception':
      return [item.exceptionType, item.thrownIn]
    case 'dependency':
      return [item.target]
  }
}
const topicsOf = (evidence: Evidence[]) => evidence.map((item) => [item.type, ...topicOf(item)])

async function evidenceOf({ postgres }: Stores, projectId: string, id: string) {
  const issue = await postgres.query.issue.findFirst({
    columns: { evidence: true },
    where: { projectId, id },
  })
  if (!issue) throw new NotFoundError()
  return issue.evidence
}

/** The whole team sees the same explanation. Opening it again never asks the AI again. */
export async function explanationOf(
  stores: Stores,
  project: Project,
  issueId: string,
): Promise<ExplanationState> {
  const explanations = stores.postgres.query.issueExplanation
  const [evidence, connection, ready, latest] = await Promise.all([
    evidenceOf(stores, project.id, issueId),
    connectionOf(stores, project),
    explanations.findFirst({ where: { issueId, status: 'ready' }, orderBy: { createdAt: 'desc' } }),
    explanations.findFirst({ where: { issueId }, orderBy: { createdAt: 'desc' } }),
  ])
  return {
    ai: connection && { provider: connection.provider, model: connection.model },
    explanation: ready?.content
      ? {
          model: ready.model,
          evidence: ready.evidence,
          content: ready.content,
          createdAt: ready.createdAt.getTime(),
          outdated: !isDeepStrictEqual(topicsOf(ready.evidence), topicsOf(evidence)),
        }
      : null,
    attempt:
      latest && latest.status !== 'ready'
        ? {
            status: latest.status,
            model: latest.model,
            error: latest.error,
            createdAt: latest.createdAt.getTime(),
          }
        : null,
  }
}

/** Asks the worker to explain from the current evidence. Uses the existing request if someone already asked. */
export async function requestExplanation(
  stores: Stores,
  project: Project,
  issueId: string,
  requestedBy: string,
) {
  const [evidence, connection] = await Promise.all([
    evidenceOf(stores, project.id, issueId),
    connectionOf(stores, project),
  ])
  if (!connection) throw new AiNotConnectedError()
  const { provider, model } = connection
  await stores.postgres
    .insert(issueExplanation)
    .values({ issueId, provider, model, evidence, requestedBy })
    .onConflictDoNothing()
}
