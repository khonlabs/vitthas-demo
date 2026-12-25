import { connectModel, explain, failureMessage } from '@vitthas/ai'
import { type AiConnection, AiSetting } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import type { Job, JobContext } from '../job'

const { issueExplanation } = schema

/** How often to look for new requests. People wait in front of the page for this. */
const POLL_MS = 2_000
/** A self-hosted model can only work on a few issues at a time. The rest of that organization's requests wait. */
const AT_ONCE_PER_ORGANIZATION = 3

const waitingIn = (postgres: Database) =>
  postgres.query.issueExplanation.findMany({
    where: { status: 'pending' },
    with: {
      issue: {
        columns: { kind: true, title: true },
        with: { project: { columns: { organizationId: true } } },
      },
    },
    orderBy: { createdAt: 'asc' },
  })
type Waiting = Awaited<ReturnType<typeof waitingIn>>[number]
type Outcome = Partial<typeof issueExplanation.$inferInsert>

async function askAi(
  { id, issue, evidence }: Waiting,
  connection: AiConnection,
  { signal, log }: JobContext,
): Promise<Outcome> {
  const { provider, model } = connection
  const startedAt = performance.now()
  try {
    const { problems, ...explained } = await explain(
      connectModel(connection),
      { ...issue, evidence },
      { signal },
    )
    const tookMs = Math.round(performance.now() - startedAt)
    log.info('AI explained an issue', { explanation: id, model, tookMs, problems })
    return { status: 'ready', provider, model, ...explained }
  } catch (error) {
    signal.throwIfAborted()
    log.warn('AI could not explain an issue', { explanation: id, model, error })
    return {
      status: 'failed',
      provider,
      model,
      error:
        failureMessage(error) ??
        'Something went wrong on our side. Try again, and check the worker log if it keeps failing.',
    }
  }
}

/** Uses the key of the organization that owns the issue, as it is now rather than when it was requested. */
async function explainOne(request: Waiting, context: JobContext) {
  const { postgres, settings } = context
  const connection = await settings.of(request.issue.project.organizationId).read(AiSetting)
  const outcome: Outcome = connection
    ? await askAi(request, connection, context)
    : { status: 'failed', error: 'An owner of this organization disconnected AI.' }
  await postgres
    .update(issueExplanation)
    .set({ ...outcome, completedAt: new Date() })
    .where(eq(issueExplanation.id, request.id))
}

/**
 * Writes the explanations people asked for. A request stays `pending` when the worker stops halfway,
 * so the next worker picks it up. It runs outside the web app because a self-hosted model takes minutes.
 *
 * One run keeps going while anything is being explained and keeps accepting new requests meanwhile,
 * so an organization with a slow model never holds up the others.
 */
export const explainIssues: Job = {
  name: 'explain-issues',
  everyMs: POLL_MS,
  async run(context) {
    const stop = new AbortController()
    const signal = AbortSignal.any([context.signal, stop.signal])
    const running = new Map<string, { organizationId: string; done: Promise<unknown> }>()
    const finished: string[] = []
    const hasRoom = (organizationId: string) =>
      [...running.values()].filter((task) => task.organizationId === organizationId).length <
      AT_ONCE_PER_ORGANIZATION

    try {
      while (true) {
        // Before reading, or a request read just before it finished would be explained twice.
        for (const id of finished.splice(0)) running.delete(id)
        for (const request of await waitingIn(context.postgres)) {
          const { organizationId } = request.issue.project
          if (running.has(request.id) || !hasRoom(organizationId)) continue
          const done = explainOne(request, { ...context, signal }).then(() => finished.push(request.id))
          running.set(request.id, { organizationId, done })
        }
        if (running.size === 0) return
        await Promise.race([Bun.sleep(POLL_MS), ...[...running.values()].map((task) => task.done)])
      }
    } finally {
      // One failure ends the run. The others must not go on unseen and then be asked again by the next run.
      stop.abort()
      await Promise.allSettled([...running.values()].map((task) => task.done))
    }
  },
}
