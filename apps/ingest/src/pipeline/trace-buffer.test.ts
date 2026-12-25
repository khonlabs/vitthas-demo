import { expect, test } from 'bun:test'
import type { Span } from '@vitthas/core'
import { approximateBytes } from './byte-size'
import { type CompleteTrace, TraceBuffer } from './trace-buffer'

const span = (
  traceId: string,
  spanId = 'root',
  parentSpanId: string | null = null,
  patch: Partial<Span> = {},
) => ({ traceId, spanId, parentSpanId, kind: 'internal', layer: 'provider', ...patch }) as Span

const setup = (maxBytes = Number.POSITIVE_INFINITY) => {
  const done: CompleteTrace[] = []
  const waits = { idleMs: 100, serviceWaitMs: 300, maxAgeMs: 1000 }
  return { done, buffer: new TraceBuffer({ ...waits, maxBytes }, (trace) => done.push(trace)) }
}
/** When a trace is passed on if no new spans ever arrive */
const waitOf = (...spans: Span[]) => {
  const { buffer, done } = setup()
  buffer.add('p', spans, 0)
  for (let now = 0; ; now += 50) {
    buffer.flush(now)
    if (done.length > 0) return now
  }
}

test('waits until no new spans arrive, then passes on the whole trace', () => {
  const { buffer, done } = setup()
  buffer.add('p', [span('a')], 0)
  buffer.add('p', [span('a', 'child', 'root')], 80)
  buffer.flush(150)
  expect(done).toHaveLength(0)
  buffer.flush(180)
  expect(done.map((t) => t.spans.length)).toEqual([2])
  expect(buffer.bytes).toBe(0)
})

test('waits as long as the evidence says something is missing', () => {
  const server = { kind: 'server', layer: 'request' } as const
  const call = { kind: 'client', layer: 'external' } as const
  expect(waitOf(span('a', 'root', null, server))).toBe(100)
  // The caller or the downstream service sends in a different batch
  expect(waitOf(span('a', 'orders', 'gateway-call', server))).toBe(300)
  expect(waitOf(span('a', 'root', null, server), span('a', 'call', 'root', call))).toBe(300)
  const answered = span('a', 'orders', 'call', server)
  expect(waitOf(span('a', 'root', null, server), span('a', 'call', 'root', call), answered)).toBe(100)
  // The guard ended before the request, so the request is still running
  expect(waitOf(span('a', 'guard', 'root'))).toBe(1000)
})

test('the same trace id in different projects does not mix', () => {
  const { buffer, done } = setup()
  buffer.add('p', [span('a')])
  buffer.add('q', [span('a')])
  buffer.drain()
  expect(done.map((t) => t.projectId)).toEqual(['p', 'q'])
})

test('a trace that never ends is passed on at the maximum age', () => {
  const { buffer, done } = setup()
  buffer.add('p', [span('a')], 0)
  buffer.add('p', [span('a')], 990)
  buffer.flush(1000)
  expect(done).toHaveLength(1)
})

test('when memory is over the limit, the oldest one is passed on early', () => {
  const { buffer, done } = setup(approximateBytes(span('a')) * 2)
  buffer.add('p', [span('a'), span('b'), span('c')], 0)
  buffer.flush(1)
  expect(done.map((t) => t.spans[0].traceId)).toEqual(['a'])
})
