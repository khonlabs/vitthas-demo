import { expect, test } from 'bun:test'
import { missingFrom } from './missing'
import type { Span } from './span'

const span = (spanId: string, parentSpanId: string | null, patch: Partial<Span> = {}) =>
  ({ spanId, parentSpanId, service: 'api', kind: 'internal', layer: 'provider', ...patch }) as Span
const request = span('request', null, { kind: 'server', layer: 'request' })

test.each([
  ['nothing, when every step is there', [request, span('step', 'request')], 'nothing'],
  ['the step around it, when only the inner one is there', [span('step', 'request')], 'parent'],
  [
    'the other service, when it has not answered a call',
    [request, span('call', 'request', { kind: 'client', layer: 'external' })],
    'service',
  ],
  [
    'nothing, when a request put work in a queue, because that work can start at any time',
    [request, span('add', 'request', { kind: 'producer', layer: 'external' })],
    'nothing',
  ],
])('a trace waits for %s', (_, spans, missing) => expect(missingFrom(spans)).toBe(missing as never))
