import { expect, test } from 'bun:test'
import type { Span } from '@vitthas/core'
import { type CompleteTrace, TraceBuffer } from './trace-buffer'

const span = (traceId: string) => ({ traceId }) as Span
const setup = () => {
  const done: CompleteTrace[] = []
  return { done, buffer: new TraceBuffer({ idleMs: 100, maxAgeMs: 1000, maxSpans: 3 }, (t) => done.push(t)) }
}

test('รอจนไม่มี span ใหม่แล้วจึงส่งต่อทั้ง trace', () => {
  const { buffer, done } = setup()
  buffer.add('p', [span('a')], 0)
  buffer.add('p', [span('a')], 80)
  buffer.flushIdle(150)
  expect(done).toHaveLength(0)
  buffer.flushIdle(180)
  expect(done.map((t) => t.spans.length)).toEqual([2])
  expect(buffer.size).toBe(0)
})

test('trace id ซ้ำกันคนละโปรเจกต์ไม่ปนกัน', () => {
  const { buffer, done } = setup()
  buffer.add('p', [span('a')])
  buffer.add('q', [span('a')])
  buffer.drain()
  expect(done.map((t) => t.projectId)).toEqual(['p', 'q'])
})

test('trace ที่ไม่ยอมจบถูกส่งต่อเมื่อถึงอายุสูงสุด', () => {
  const { buffer, done } = setup()
  buffer.add('p', [span('a')], 0)
  buffer.add('p', [span('a')], 990)
  buffer.flushIdle(1000)
  expect(done).toHaveLength(1)
})

test('เต็มแล้วไม่รับทั้งชุด', () => {
  const { buffer } = setup()
  expect(buffer.add('p', [span('a'), span('a')])).toBe(true)
  expect(buffer.add('p', [span('b'), span('b')])).toBe(false)
  expect(buffer.size).toBe(2)
})
