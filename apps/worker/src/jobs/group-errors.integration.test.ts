import { afterAll, beforeAll, expect, test } from 'bun:test'
import { schema } from '@vitthas/postgres'
import {
  createTestDatabases,
  createTestProject,
  exceptionIn,
  requestSpan,
  storeTrace,
} from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { testContext } from '../test-context'
import { groupErrors } from './group-errors'

const MINUTE = 60_000
const NOW = Date.now()

let db: Awaited<ReturnType<typeof createTestDatabases>>
let projectId: string

const run = () => groupErrors.run(testContext(db))

/** A request that failed in `fn` and ended `minutesAgo` minutes ago */
const fail = (
  fn: string,
  minutesAgo: number,
  { message = 'boom', version = '1.0.0', project = projectId } = {},
) =>
  storeTrace(db.clickhouse, project, [
    requestSpan({
      startMs: NOW - minutesAgo * MINUTE - 10,
      failed: true,
      serviceVersion: version,
      exceptions: [exceptionIn(fn, message)],
    }),
  ])

/** The issue for the error in this trace */
async function issueOf({ exceptions }: Awaited<ReturnType<typeof fail>>) {
  const issue = await db.postgres.query.issue.findFirst({
    where: { projectId, fingerprint: exceptions[0]!.fingerprint },
    with: { suspectDeployment: { columns: { version: true } } },
  })
  return issue!
}

const change = (id: string, set: Partial<typeof schema.issue.$inferInsert>) =>
  db.postgres.update(schema.issue).set(set).where(eq(schema.issue.id, id))

beforeAll(async () => {
  db = await createTestDatabases()
  projectId = (await createTestProject(db.postgres, 'Shop')).project.id
  // The first version started sending data before every event in the tests
  await storeTrace(db.clickhouse, projectId, [requestSpan({ startMs: NOW - 600 * MINUTE })])
})
afterAll(() => db.drop())

test('errors with the same cause become one issue with evidence, and running again changes nothing', async () => {
  await fail('list', 300, { message: 'order 1 is gone' })
  const latest = await fail('list', 200, { message: 'order 2 is gone' })
  await run()
  const issue = await issueOf(latest)
  expect(issue).toMatchObject({
    kind: 'error',
    status: 'open',
    title: 'TypeError: order 2 is gone',
    service: 'shop',
    routeId: latest.requests[0]!.route.id,
    firstSeenAt: new Date(NOW - 300 * MINUTE),
    lastSeenAt: new Date(NOW - 200 * MINUTE),
    suspectDeployment: null,
    evidence: [
      {
        id: 'E1',
        type: 'exception',
        traceId: latest.traceId,
        count: 2,
        stack: [{ fn: 'list', file: 'src/orders.ts', line: 3, inApp: true }],
      },
    ],
  })
  await run()
  expect(await issueOf(latest)).toEqual(issue)
  expect(await db.postgres.$count(schema.issue)).toBe(1)
})

test('an error in the first request of a new version points to that deploy at once', async () => {
  const trace = await fail('checkout', 100, { version: '1.1.0' })
  await run()
  const issue = await issueOf(trace)
  expect(issue.suspectDeployment).toEqual({ version: '1.1.0' })
  expect(issue.evidence[1]).toMatchObject({
    id: 'E2',
    type: 'deployment',
    deploy: { version: '1.1.0', previousVersion: '1.0.0' },
  })
})

test('a resolved issue reopens when it happens again and points to the deploy that brought it back', async () => {
  const { id } = await issueOf(await fail('checkout', 90, { version: '1.1.0' }))
  await change(id, { status: 'resolved', resolvedAt: new Date(NOW - 60 * MINUTE) })

  // A trace from before the fix that has just arrived
  await run()
  await fail('checkout', 70, { version: '1.1.0' })
  await run()
  expect(await db.postgres.query.issue.findFirst({ where: { id } })).toMatchObject({
    status: 'resolved',
    lastSeenAt: new Date(NOW - 70 * MINUTE),
  })

  const again = await fail('checkout', 5, { version: '1.2.0' })
  await run()
  const reopened = await issueOf(again)
  expect(reopened).toMatchObject({
    id,
    status: 'open',
    resolvedAt: null,
    resolvedBy: null,
    reopenedAt: new Date(NOW - 5 * MINUTE),
    firstSeenAt: new Date(NOW - 100 * MINUTE),
    suspectDeployment: { version: '1.2.0' },
  })

  await fail('checkout', 4, { version: '1.2.0' })
  await run()
  expect(await issueOf(again)).toMatchObject({ status: 'open', reopenedAt: reopened.reopenedAt })
})

test('coming back without a new deploy does not blame the deploy suspected before', async () => {
  const trace = await fail('refund', 50, { version: '1.3.0' })
  await run()
  const { id, suspectDeployment } = await issueOf(trace)
  expect(suspectDeployment).toEqual({ version: '1.3.0' })
  await change(id, { status: 'resolved', resolvedAt: new Date(NOW - 40 * MINUTE) })

  for (const minutesAgo of [30, 20]) {
    await fail('refund', minutesAgo, { version: '1.3.0' })
    await run()
    expect(await issueOf(trace)).toMatchObject({ status: 'open', suspectDeployment: null })
  }
})

test('an ignored issue stays ignored but still knows when it last happened', async () => {
  const trace = await fail('search', 30)
  await run()
  const { id } = await issueOf(trace)
  await change(id, { status: 'ignored' })
  await fail('search', 10)
  await run()
  expect(await issueOf(trace)).toMatchObject({
    status: 'ignored',
    lastSeenAt: new Date(NOW - 10 * MINUTE),
    reopenedAt: null,
  })
})

test('evidence stops changing after two hours, so explanations that cite it still match', async () => {
  const trace = await fail('export', 30, { message: 'row 1' })
  await run()
  const { id, evidence } = await issueOf(trace)
  await change(id, { createdAt: new Date(Date.now() - 121 * MINUTE) })
  await fail('export', 10, { message: 'row 2' })
  await run()
  expect(await issueOf(trace)).toMatchObject({
    title: 'TypeError: row 1',
    evidence,
    lastSeenAt: new Date(NOW - 10 * MINUTE),
  })
})

test('telemetry of a deleted project does not break the job', async () => {
  const deleted = crypto.randomUUID()
  await fail('list', 5, { project: deleted })
  const trace = await fail('newest', 5)
  await run()
  expect((await issueOf(trace)).status).toBe('open')
  expect(await db.postgres.$count(schema.issue, eq(schema.issue.projectId, deleted))).toBe(0)
})
