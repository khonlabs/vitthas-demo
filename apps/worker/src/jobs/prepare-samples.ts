import { type ClickHouse, rawAs, removeTelemetry } from '@vitthas/clickhouse'
import { createApiKey, schema } from '@vitthas/postgres'
import { SCENARIOS, simulate } from '@vitthas/simulator'
import { eq } from 'drizzle-orm'
import type { Job, JobContext } from '../job'
import { detectIssues } from './detect-issues'
import { groupErrors } from './group-errors'

const { apiKey, project } = schema

const POLL_MS = 250
/** The receiver waits a few seconds for traces to complete before writing. Longer than this means something is wrong. */
const STORE_TIMEOUT_MS = 60_000

const storedTraces = async ({ query }: ClickHouse, projectId: string) => {
  const [row] = await query
    .table('requests')
    .select([rawAs<number, 'traces'>('uniqExact(trace_id)', 'traces')])
    .where('project_id', 'eq', projectId)
    .execute()
  return row?.traces ?? 0
}

async function waitUntilStored(clickhouse: ClickHouse, projectId: string, traces: number) {
  const deadline = Date.now() + STORE_TIMEOUT_MS
  while ((await storedTraces(clickhouse, projectId)) < traces) {
    if (Date.now() > deadline) throw new Error('The receiver has not written all of the sample data')
    await Bun.sleep(POLL_MS)
  }
}

type Sample = Pick<typeof project.$inferSelect, 'id' | 'name'>

async function prepare(context: JobContext, endpoint: string, { id, name }: Sample) {
  const { postgres, clickhouse } = context
  const scenario = SCENARIOS.find((candidate) => candidate.name === name)
  if (!scenario) throw new Error(`There is no simulated system called ${name}`)
  // The previous round may have stopped halfway. Always starting empty leaves exactly one set of data.
  await removeTelemetry(clickhouse, [id])
  await postgres.delete(apiKey).where(eq(apiKey.projectId, id))
  const { secret } = await createApiKey(postgres, { projectId: id, name: 'Sample data' })
  const traces = await simulate({ scenario, endpoint, apiKey: secret, seed: scenario.seed })
  await waitUntilStored(clickhouse, id, traces)
  // Detect now instead of waiting for the next round, so users see every issue the first time they open it
  await groupErrors.run(context)
  await detectIssues.run(context)
  await postgres.update(project).set({ sample: 'ready' }).where(eq(project.id, id))
}

/** Fills a sample project the user just created, through the receiver like a real app. Failures are retried next round. */
export const prepareSamples = (endpoint: string): Job => ({
  name: 'prepare-samples',
  everyMs: 1_000,
  async run(context) {
    const samples = await context.postgres.query.project.findMany({
      columns: { id: true, name: true },
      where: { sample: 'preparing' },
    })
    for (const sample of samples) await prepare(context, endpoint, sample)
  },
})
