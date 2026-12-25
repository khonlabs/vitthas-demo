import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rawAs } from '@vitthas/clickhouse'
import { SAMPLE_PROJECT } from '@vitthas/contracts'
import { recreateSampleProject, schema } from '@vitthas/postgres'
import { SCENARIOS } from '@vitthas/simulator'
import {
  createTestDatabases,
  createTestProject,
  requestSpan,
  startIngest,
  storeTrace,
} from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { testContext } from '../test-context'
import { prepareSamples } from './prepare-samples'
import { removeDeletedTelemetry } from './remove-deleted-telemetry'

const SCENARIO = SCENARIOS.find(({ name }) => name === SAMPLE_PROJECT)!

let db: Awaited<ReturnType<typeof createTestDatabases>>
let ingest: Awaited<ReturnType<typeof startIngest>>
let organizationId: string

const context = () => testContext(db)

beforeAll(async () => {
  db = await createTestDatabases()
  ingest = await startIngest(db.env)
  organizationId = (await createTestProject(db.postgres, 'Shop')).project.organizationId
})
afterAll(async () => {
  await ingest.stop()
  await db.drop()
})

const createSample = async () => {
  const sample = { organizationId, name: SAMPLE_PROJECT, sample: 'preparing' } as const
  return (await recreateSampleProject(db.postgres, sample)).project.id
}

const statusOf = async (id: string) => (await db.postgres.query.project.findFirst({ where: { id } }))?.sample

async function countIn(table: 'requests' | 'spans' | 'service_versions', projectId: string) {
  const [row] = await db.clickhouse.query
    .table(table)
    .select([rawAs<number, 'rows'>('count()', 'rows')])
    .where('project_id', 'eq', projectId)
    .execute()
  return Number(row!.rows)
}

test('when the receiver is not ready the sample project waits, and the next round fills it with data and detected issues', async () => {
  const id = await createSample()
  await expect(prepareSamples('http://localhost:1').run(context())).rejects.toThrow()
  expect(await statusOf(id)).toBe('preparing')

  await prepareSamples(ingest.endpoint).run(context())
  expect(await statusOf(id)).toBe('ready')
  const issues = await db.postgres.query.issue.findMany({ where: { projectId: id } })
  for (const { kind, route } of SCENARIO.problems)
    expect(issues).toContainEqual(
      expect.objectContaining({ kind, title: expect.stringMatching(`^${RegExp.escape(route)} `) }),
    )
}, 60_000)

test('when the previous round stopped halfway, doing it again leaves one set of data', async () => {
  const id = await createSample()
  await prepareSamples(ingest.endpoint).run(context())
  const requests = await countIn('requests', id)
  expect(requests).toBeGreaterThan(0)

  await db.postgres.update(schema.project).set({ sample: 'preparing' }).where(eq(schema.project.id, id))
  await prepareSamples(ingest.endpoint).run(context())
  expect(await countIn('requests', id)).toBe(requests)
}, 60_000)

test('deletes telemetry of deleted projects without touching the others', async () => {
  const deleted = (await createTestProject(db.postgres, 'Old')).project.id
  const kept = (await createTestProject(db.postgres, 'Kept')).project.id
  for (const id of [deleted, kept]) await storeTrace(db.clickhouse, id, [requestSpan()])
  await db.postgres.delete(schema.project).where(eq(schema.project.id, deleted))

  await removeDeletedTelemetry.run(context())
  for (const table of ['requests', 'spans', 'service_versions'] as const) {
    expect(await countIn(table, deleted)).toBe(0)
    expect(await countIn(table, kept)).toBe(1)
  }
})
