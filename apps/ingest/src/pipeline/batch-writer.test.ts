import { expect, test } from 'bun:test'
import type { ClickHouse, TelemetryRows } from '@vitthas/clickhouse'
import { createLogger } from '@vitthas/runtime'
import { BatchWriter } from './batch-writer'

const rowsOf = (id: string) =>
  ({ requests: [{ trace_id: id }], spans: [{ trace_id: id }], exceptions: [] }) as unknown as TelemetryRows

/** A database that remembers tokens like ClickHouse and fails as told on each call */
function setup(outcomes: ('ok' | 'down' | 'answer-lost')[]) {
  const stored = new Map<string, unknown[]>()
  const order: string[] = []
  const insert: ClickHouse['insert'] = async (table, rows, options) => {
    if (rows.length === 0) return
    const outcome = outcomes.shift() ?? 'ok'
    if (outcome !== 'down') stored.set(`${table}:${options?.token}`, rows)
    if (outcome !== 'ok') throw new TypeError('Cannot connect')
    order.push(table)
  }
  const logs: string[] = []
  const log = (message: string) => void logs.push(message)
  const writer = new BatchWriter({ insert }, { ...createLogger('test'), info: log, warn: log, error: log })
  const count = (table: string) =>
    [...stored].filter(([key]) => key.startsWith(table)).reduce((sum, [, rows]) => sum + rows.length, 0)
  return { writer, order, count, logs }
}

test('after the database stops and comes back, data is complete without duplicates, even when a write worked but its answer was lost', async () => {
  const { writer, count, logs } = setup(['answer-lost', 'down', 'ok'])
  writer.add(rowsOf('a'))
  const writing = writer.flush()
  writer.add(rowsOf('b'))
  expect(writer.bytes).toBeGreaterThan(0)
  await writing
  expect([count('requests'), count('spans'), writer.bytes]).toEqual([2, 2, 0])
  expect(logs).toHaveLength(2)
})

test('a request always appears in the list after its details', async () => {
  const { writer, order } = setup([])
  writer.add(rowsOf('a'))
  await writer.flush()
  expect(order).toEqual(['spans', 'requests'])
})

test('stopping the process while the database is down stops waiting on time and says what was lost', async () => {
  const { writer, logs } = setup(Array(100).fill('down'))
  writer.add(rowsOf('a'))
  await writer.close(50)
  expect(writer.bytes).toBe(0)
  expect(logs.at(-1)).toContain('lost')
})
