import { afterEach, beforeEach, expect, test } from 'bun:test'
import { join } from 'node:path'
import { schema } from '@vitthas/postgres'
import { createTestDatabases, createTestProject, requestSpan, storeTraces } from '@vitthas/testing'

/* Stops a real worker halfway, then starts a new one on the same databases */

const { jobState, notificationDelivery } = schema

let db: Awaited<ReturnType<typeof createTestDatabases>>
let workers: Bun.Subprocess[]
let received: { id: string; body: string }[]
/** The receiver has the message but does not answer until released */
let answer: PromiseWithResolvers<void>
let receiver: ReturnType<typeof startReceiver>

const startReceiver = () =>
  Bun.serve({
    port: 0,
    async fetch(request) {
      received.push({ id: request.headers.get('webhook-id')!, body: await request.text() })
      await answer.promise
      return new Response('ok')
    },
  })

function startWorker() {
  const worker = Bun.spawn(['bun', join(import.meta.dir, 'main.ts')], {
    env: { ...process.env, ...db.env },
    stdout: 'ignore',
    stderr: 'ignore',
  })
  workers.push(worker)
  return worker
}

async function until<T>(check: () => T | Promise<T>): Promise<NonNullable<T>> {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await Bun.sleep(10)
  }
  throw new Error('Waited too long')
}

const delivery = async () => (await db.postgres.select().from(notificationDelivery))[0]
const sent = () => until(async () => (await delivery())?.status === 'sent')

/** A worker that just started has checked every pending delivery at least once */
async function checkedAfter(started: Date) {
  await until(async () => {
    const jobs = await db.postgres.select().from(jobState)
    return ['evaluate-alerts', 'deliver-notifications'].every((name) =>
      jobs.some((job) => job.name === name && job.lastSucceededAt && job.lastSucceededAt > started),
    )
  })
}

beforeEach(async () => {
  db = await createTestDatabases()
  workers = []
  received = []
  answer = Promise.withResolvers()
  receiver = startReceiver()
  const { project } = await createTestProject(db.postgres, 'Shop')
  await storeTraces(
    db.clickhouse,
    project.id,
    Array.from({ length: 50 }, () => [requestSpan({ startMs: Date.now() - 1000, failed: true })]),
  )
  await db.postgres.insert(schema.alertRule).values({
    projectId: project.id,
    name: 'Failing often',
    metric: 'errorRate',
    threshold: 5,
    windowMinutes: 15,
    channel: 'webhook',
    target: receiver.url.href,
  })
})
afterEach(async () => {
  for (const worker of workers) worker.kill('SIGKILL')
  await Promise.all(workers.map((worker) => worker.exited))
  await receiver.stop(true)
  await db.drop()
})

test('killed after finding the event but before sending, the new worker sends it once', async () => {
  answer.resolve()
  const first = startWorker()
  await until(delivery)
  first.kill('SIGKILL')
  await first.exited
  expect(received).toHaveLength(0)

  const restarted = new Date()
  startWorker()
  await sent()
  await checkedAfter(restarted)
  expect(received).toHaveLength(1)
  expect(await db.postgres.$count(schema.alertIncident)).toBe(1)
}, 30_000)

test('told to stop while sending, it waits for the result, so the new worker does not send again', async () => {
  const first = startWorker()
  await until(() => received.length)
  first.kill('SIGTERM')
  await Bun.sleep(200)
  expect(first.exitCode).toBeNull()
  answer.resolve()
  expect(await first.exited).toBe(0)
  expect(await delivery()).toMatchObject({ status: 'sent', attempts: 1 })

  const restarted = new Date()
  startWorker()
  await checkedAfter(restarted)
  expect(received).toHaveLength(1)
}, 30_000)

test('killed while waiting for the answer, it sends again with the same id and body so the receiver can drop the duplicate', async () => {
  const first = startWorker()
  await until(() => received.length)
  first.kill('SIGKILL')
  await first.exited
  answer.resolve()

  const restarted = new Date()
  startWorker()
  await checkedAfter(restarted)
  // Not sent again until the old worker has certainly stopped
  expect(received).toHaveLength(1)
  await db.postgres.update(notificationDelivery).set({ nextAttemptAt: new Date() })
  await sent()
  expect(received).toHaveLength(2)
  expect(received[1]).toEqual(received[0]!)
}, 30_000)
