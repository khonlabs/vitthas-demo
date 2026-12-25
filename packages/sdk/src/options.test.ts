import { describe, expect, test } from 'bun:test'
import { hasApiKey, tracesUrl } from './options'

describe('the address for sending traces', () => {
  test('without any settings it sends to the receiver on this machine', () => {
    expect(tracesUrl({}, {})).toBe('http://localhost:4318/v1/traces')
  })

  test.each([
    'https://trace.example.com/otlp',
    'https://trace.example.com/otlp/',
    'https://trace.example.com/otlp/v1/traces',
  ])('accepts both the base address and the full address %s', (endpoint) => {
    expect(tracesUrl({ endpoint }, {})).toBe('https://trace.example.com/otlp/v1/traces')
    expect(tracesUrl({}, { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint })).toBe(
      'https://trace.example.com/otlp/v1/traces',
    )
  })

  test('values in code come before environment variables', () => {
    const env = { OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'http://env/custom' }
    expect(tracesUrl({}, env)).toBe('http://env/custom')
    expect(tracesUrl({ endpoint: 'http://code:4318' }, env)).toBe('http://code:4318/v1/traces')
  })
})

test('knows there is an API key, whether it is set in code or in the OpenTelemetry headers', () => {
  expect(hasApiKey({ apiKey: 'k' }, {})).toBe(true)
  expect(hasApiKey({}, { OTEL_EXPORTER_OTLP_HEADERS: 'a=b,X-Vitthas-Key=k' })).toBe(true)
  expect(hasApiKey({ apiKey: '' }, { OTEL_EXPORTER_OTLP_HEADERS: 'a=b' })).toBe(false)
})
