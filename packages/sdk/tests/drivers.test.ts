import { afterAll, beforeAll, expect, test } from 'bun:test'
import { tracingChannel } from 'node:diagnostics_channel'
import { traceDrivers } from '../src/drivers'
import { recordSpans } from './recorder'

const recorder = recordSpans()
beforeAll(traceDrivers)
afterAll(recorder.stop)

/** ส่งข้อความแบบเดียวกับที่ library ส่ง รูปแบบนี้คือสัญญาของ library ไม่ใช่ของเรา */
const publish = (channel: string, command: object, run = async () => {}) =>
  recorder.inRequest(() =>
    tracingChannel(channel)
      .tracePromise(run, command)
      .catch(() => {}),
  )

test('mysql2 ได้ชื่อคำสั่งและโครงของ SQL โดยไม่มีค่า', async () => {
  const [span] = await publish('mysql2:query', {
    query: `SELECT * FROM users WHERE email = "a@b.c"`,
    values: ['secret'],
    database: 'shop',
    serverAddress: 'db',
    serverPort: 3306,
  })
  expect(span!.name).toBe('SELECT users')
  expect(span!.attributes).toMatchObject({
    'db.system.name': 'mysql',
    'db.namespace': 'shop',
    'db.query.text': 'SELECT * FROM users WHERE email = ?',
    'server.address': 'db',
    'server.port': 3306,
    'fw.layer': 'db',
    'fw.native': 'mysql2',
  })
  expect(JSON.stringify(span!.attributes)).not.toContain('secret')
})

test.each(['ioredis', 'node-redis'])('%s ได้ชื่อคำสั่งโดยไม่มี key หรือค่า', async (library) => {
  const command = { command: 'set', args: ['session:1', 'secret'], database: 0, serverAddress: 'cache' }
  const [single] = await publish(`${library}:command`, command)
  const [batch] = await publish(`${library}:batch`, { batchSize: 3, serverAddress: 'cache' })
  expect([single!.name, batch!.name]).toEqual(['SET', 'PIPELINE 3'])
  expect(JSON.stringify(single!.attributes)).not.toMatch(/secret|session/)
})

test('คำสั่งที่ล้มเหลวบอกรหัสของฐานข้อมูล', async () => {
  const [span] = await publish('mysql2:execute', { query: 'SELECT * FROM nope' }, async () => {
    throw Object.assign(new Error("Table 'nope' doesn't exist"), { code: 'ER_NO_SUCH_TABLE' })
  })
  expect(span!.attributes['error.type']).toBe('ER_NO_SUCH_TABLE')
  expect(span!.events[0]!.attributes!['exception.message']).toBe("Table 'nope' doesn't exist")
})

test('คำสั่งตอนเริ่มแอปที่ไม่ได้อยู่ในคำขอไม่ถูกส่ง', async () => {
  await tracingChannel('mysql2:query').tracePromise(async () => {}, { query: 'SELECT 1' })
  expect(recorder.spans().some((span) => span.name === 'SELECT')).toBe(false)
})
