import { afterAll, beforeAll, expect, mock, test } from 'bun:test'
import { tracingChannel } from 'node:diagnostics_channel'
import { traceDrivers } from '../src/drivers'
import { recordSpans } from './recorder'

const recorder = recordSpans()
beforeAll(traceDrivers)
afterAll(recorder.stop)

/** Sends the same messages as the library. The format is the library's contract, not ours. */
const publish = (channel: string, command: object, run = async () => {}) =>
  recorder.inRequest(() =>
    tracingChannel(channel)
      .tracePromise(run, command)
      .catch(() => {}),
  )

test('mysql2 gives the query name and the shape of the SQL without values', async () => {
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

test.each(['ioredis', 'node-redis'])('%s gives the command name without keys or values', async (library) => {
  const command = { command: 'set', args: ['session:1', 'secret'], database: 0, serverAddress: 'cache' }
  const [single] = await publish(`${library}:command`, command)
  const [batch] = await publish(`${library}:batch`, { batchSize: 3, serverAddress: 'cache' })
  expect([single!.name, batch!.name]).toEqual(['SET', 'PIPELINE 3'])
  expect(JSON.stringify(single!.attributes)).not.toMatch(/secret|session/)
})

test('a failed query reports the database code', async () => {
  const [span] = await publish('mysql2:execute', { query: 'SELECT * FROM nope' }, async () => {
    throw Object.assign(new Error("Table 'nope' doesn't exist"), { code: 'ER_NO_SUCH_TABLE' })
  })
  expect(span!.attributes['error.type']).toBe('ER_NO_SUCH_TABLE')
  expect(span!.events[0]!.attributes!['exception.message']).toBe("Table 'nope' doesn't exist")
})

test('a message that a library sends in another shape does not end the app', async () => {
  const uncaught = mock()
  process.on('uncaughtException', uncaught)
  await publish('mysql2:query', { query: { sql: 'SELECT 1' } })
  await Bun.sleep(1)
  process.off('uncaughtException', uncaught)
  expect(uncaught).not.toHaveBeenCalled()
})

test('queries at startup, outside a request, are not sent', async () => {
  await tracingChannel('mysql2:query').tracePromise(async () => {}, { query: 'SELECT 1' })
  expect(recorder.spans().some((span) => span.name === 'SELECT')).toBe(false)
})
