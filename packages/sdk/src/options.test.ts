import { describe, expect, test } from 'bun:test'
import { hasApiKey, tracesUrl } from './options'

describe('ที่อยู่สำหรับส่ง trace', () => {
  test('ไม่ตั้งอะไรเลยส่งไปที่ตัวรับในเครื่อง', () => {
    expect(tracesUrl({}, {})).toBe('http://localhost:4318/v1/traces')
  })

  test.each([
    'https://trace.example.com/otlp',
    'https://trace.example.com/otlp/',
    'https://trace.example.com/otlp/v1/traces',
  ])('รับได้ทั้งที่อยู่หลักและที่อยู่เต็ม %s', (endpoint) => {
    expect(tracesUrl({ endpoint }, {})).toBe('https://trace.example.com/otlp/v1/traces')
    expect(tracesUrl({}, { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint })).toBe(
      'https://trace.example.com/otlp/v1/traces',
    )
  })

  test('ค่าในโค้ดมาก่อนตัวแปรสภาพแวดล้อม', () => {
    const env = { OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'http://env/custom' }
    expect(tracesUrl({}, env)).toBe('http://env/custom')
    expect(tracesUrl({ endpoint: 'http://code:4318' }, env)).toBe('http://code:4318/v1/traces')
  })
})

test('รู้ว่ามี API key ทั้งที่ใส่ในโค้ดและใน header ของ OpenTelemetry', () => {
  expect(hasApiKey({ apiKey: 'k' }, {})).toBe(true)
  expect(hasApiKey({}, { OTEL_EXPORTER_OTLP_HEADERS: 'a=b,X-Vitthas-Key=k' })).toBe(true)
  expect(hasApiKey({ apiKey: '' }, { OTEL_EXPORTER_OTLP_HEADERS: 'a=b' })).toBe(false)
})
