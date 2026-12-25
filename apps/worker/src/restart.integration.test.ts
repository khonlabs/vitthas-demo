import { afterEach, beforeEach, expect, test } from 'bun:test'
import { join } from 'node:path'
import { createProject, schema } from '@vitthas/postgres'
import { createTestDatabases, requestSpan, storeTraces } from '@vitthas/testing'

/* ปิด worker ตัวจริงกลางคัน แล้วเปิดตัวใหม่ต่อจากฐานข้อมูลเดิม */

const { jobState, notificationDelivery } = schema

let db: Awaited<ReturnType<typeof createTestDatabases>>
let workers: Bun.Subprocess[]
let received: { id: string; body: string }[]
/** ปลายทางรับข้อความแล้วแต่ยังไม่ตอบจนกว่าจะปล่อย */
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
  throw new Error('รอนานเกินไป')
}

const delivery = async () => (await db.postgres.select().from(notificationDelivery))[0]
const sent = () => until(async () => (await delivery())?.status === 'sent')

/** worker ที่เพิ่งเปิดตรวจรายการที่ต้องส่งครบแล้วอย่างน้อยหนึ่งรอบ */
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
  const { project } = await createProject(db.postgres, { name: 'Shop' })
  await storeTraces(
    db.clickhouse,
    project.id,
    Array.from({ length: 50 }, () => [requestSpan({ startMs: Date.now() - 1000, failed: true })]),
  )
  await db.postgres.insert(schema.alertRule).values({
    projectId: project.id,
    name: 'ล้มเหลวบ่อย',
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

test('ถูกบังคับปิดหลังพบเหตุการณ์แต่ก่อนส่ง ตัวใหม่ส่งให้ครั้งเดียว', async () => {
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

test('ถูกสั่งปิดระหว่างส่ง รอผลก่อนปิด ตัวใหม่จึงไม่ส่งซ้ำ', async () => {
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

test('ถูกบังคับปิดระหว่างรอคำตอบ ส่งใหม่ด้วยรหัสและข้อความเดิมเพื่อให้ปลายทางตัดซ้ำได้', async () => {
  const first = startWorker()
  await until(() => received.length)
  first.kill('SIGKILL')
  await first.exited
  answer.resolve()

  const restarted = new Date()
  startWorker()
  await checkedAfter(restarted)
  // ยังไม่ส่งซ้ำจนกว่าจะแน่ใจว่าตัวเดิมหยุดไปแล้ว
  expect(received).toHaveLength(1)
  await db.postgres.update(notificationDelivery).set({ nextAttemptAt: new Date() })
  await sent()
  expect(received).toHaveLength(2)
  expect(received[1]).toEqual(received[0]!)
}, 30_000)
