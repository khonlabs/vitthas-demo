import { afterAll, beforeAll, expect, test } from 'bun:test'
import { schema } from '@vitthas/postgres'
import { createTestDatabases, createTestProject, requestSpan, storeTrace } from '@vitthas/testing'
import { testContext } from '../test-context'
import { detectDeployments } from './detect-deployments'

let db: Awaited<ReturnType<typeof createTestDatabases>>
let projectId: string

const NOW = Date.UTC(2026, 11, 25, 12)

const receive = (project: string, serviceVersion: string, startMs: number) =>
  storeTrace(db.clickhouse, project, [requestSpan({ serviceVersion, startMs })])
const run = () => detectDeployments.run(testContext(db))

beforeAll(async () => {
  db = await createTestDatabases()
  projectId = (await createTestProject(db.postgres, 'Shop')).project.id
})
afterAll(() => db.drop())

test('a version seen for the first time becomes a deploy at the time of its first request', async () => {
  await receive(projectId, '1.0.0', NOW)
  await receive(projectId, '1.0.0', NOW - 60_000)
  await receive(projectId, '', NOW)
  await run()
  await receive(projectId, '1.1.0', NOW + 60_000)
  await run()

  const deployments = await db.postgres.query.deployment.findMany({
    columns: { service: true, environment: true, version: true, source: true, deployedAt: true },
    orderBy: { deployedAt: 'asc' },
  })
  const common = { service: 'shop', environment: 'production', source: 'detected' as const }
  expect(deployments).toEqual([
    { ...common, version: '1.0.0', deployedAt: new Date(NOW - 60_000) },
    { ...common, version: '1.1.0', deployedAt: new Date(NOW + 60_000) },
  ])
})

test('does not overwrite what CI reported, and ignores telemetry of deleted projects', async () => {
  await db.postgres.insert(schema.deployment).values({
    projectId,
    service: 'shop',
    environment: 'production',
    version: '1.2.0',
    source: 'reported',
    message: 'fix query',
    deployedAt: new Date(NOW),
  })
  await receive(projectId, '1.2.0', NOW + 120_000)
  await receive(crypto.randomUUID(), '9.9.9', NOW)
  await run()

  const versions = await db.postgres.query.deployment.findMany({ columns: { version: true, message: true } })
  expect(versions).toHaveLength(3)
  expect(versions).toContainEqual({ version: '1.2.0', message: 'fix query' })
})
