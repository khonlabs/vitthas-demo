import { expect, test } from 'bun:test'
import { inferFramework, inferLayer } from './infer-layer'

test('a value from the adapter always comes before guessing', () => {
  const attributes = { 'fw.layer': 'guard', 'fw.name': 'nestjs', 'express.type': 'middleware' }
  expect(inferLayer('internal', attributes)).toBe('guard')
  expect(inferFramework(attributes)).toBe('nestjs')
})

test('an app with only standard OpenTelemetry still gets layers', () => {
  expect(inferLayer('server', {})).toBe('request')
  expect(inferLayer('consumer', {})).toBe('job')
  expect(inferLayer('client', { 'db.system.name': 'postgresql' })).toBe('db')
  expect(inferLayer('client', {})).toBe('external')
  expect(inferLayer('internal', { 'express.type': 'middleware' })).toBe('middleware')
  expect(inferLayer('internal', { 'router.type': 'request_handler' })).toBe('handler')
  expect(inferFramework({ 'router.type': 'request_handler' })).toBe('express')
  expect(inferLayer('internal', {})).toBe('provider')
  expect(inferFramework({})).toBe('')
})
