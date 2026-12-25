import { connectModel, explain, failureMessage } from '@vitthas/ai'
import { type AiConnection, AiSetting } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import type { Job, JobContext } from '../job'

const { issueExplanation } = schema

/** A self-hosted AI server answers only a few at a time. The rest wait for the next round. */
const AT_ONCE = 3

const waitingIn = (postgres: Database) =>
  postgres.query.issueExplanation.findMany({
    where: { status: 'pending' },
    with: { issue: { columns: { kind: true, title: true } } },
    orderBy: { createdAt: 'asc' },
    limit: AT_ONCE,
  })
type Waiting = Awaited<ReturnType<typeof waitingIn>>[number]
type Outcome = Partial<typeof issueExplanation.$inferInsert>

async function explainOne(
  { id, issue, evidence }: Waiting,
  connection: AiConnection,
  { signal, log }: JobContext,
): Promise<Outcome> {
  const startedAt = performance.now()
  try {
    const { problems, ...explained } = await explain(
      connectModel(connection),
      { ...issue, evidence },
      { signal },
    )
    const tookMs = Math.round(performance.now() - startedAt)
    log.info('AI explained an issue', { explanation: id, model: connection.model, tookMs, problems })
    return { status: 'ready', ...explained }
  } catch (error) {
    signal.throwIfAborted()
    log.warn('AI failed to explain an issue', { explanation: id, model: connection.model, error })
    return {
      status: 'failed',
      error:
        failureMessage(error) ??
        'Something went wrong while explaining. Try again. If it keeps failing, check the worker log.',
    }
  }
}

/**
 * Explains the issues users asked about. A worker that stops halfway leaves the request `pending` and continues after a restart.
 * Kept out of the web app because a self-hosted model takes minutes, and the user may close the page in the meantime.
 */
export const explainIssues: Job = {
  name: 'explain-issues',
  everyMs: 2_000,
  async run(context) {
    const { postgres, settings } = context
    const waiting = await waitingIn(postgres)
    if (waiting.length === 0) return

    const connection = await settings.read(AiSetting)
    await Promise.all(
      waiting.map(async (request) => {
        const outcome: Outcome = connection
          ? {
              provider: connection.provider,
              model: connection.model,
              ...(await explainOne(request, connection, context)),
            }
          : { status: 'failed', error: 'The admin has disconnected the AI' }
        await postgres
          .update(issueExplanation)
          .set({ ...outcome, completedAt: new Date() })
          .where(eq(issueExplanation.id, request.id))
      }),
    )
  },
}
