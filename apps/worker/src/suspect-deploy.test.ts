import { expect, test } from 'bun:test'
import type { Deploy } from '@vitthas/contracts'
import { suspectDeployOf } from './suspect-deploy'

const HOUR = 60 * 60_000
const START = Date.UTC(2026, 11, 25)

const deploy = (version: string, hour: number): Deploy => ({
  id: version,
  service: 'shop',
  environment: 'production',
  version,
  previousVersion: null,
  ts: START + hour * HOUR,
  source: 'detected',
  commit: null,
  message: null,
  author: null,
  filesChanged: [],
})
const DEPLOYS = [deploy('1.2.0', 20), deploy('1.1.0', 10)]

const suspectAt = (hour: number, version = '', absentSince = 0) =>
  suspectDeployOf({ at: START + hour * HOUR, version, absentSince: START + absentSince * HOUR }, DEPLOYS)
    ?.version

test('blames the latest deploy before the error happened', () => {
  expect(suspectAt(9)).toBeUndefined()
  expect(suspectAt(11)).toBe('1.1.0')
  expect(suspectAt(21)).toBe('1.2.0')
})

test('uses the version of the machine that failed when it is known, even if a newer one is already running', () => {
  expect(suspectAt(20.5, '1.1.0', -20)).toBe('1.1.0')
  expect(suspectAt(20.5, '1.0.0')).toBeUndefined()
  expect(suspectAt(19.9, '1.2.0')).toBe('1.2.0')
})

test('does not blame a deploy from more than a day ago', () => {
  expect(suspectAt(43, '', -100)).toBe('1.2.0')
  expect(suspectAt(45, '', -100)).toBeUndefined()
})

test('without enough time watched before the deploy, it cannot tell a new error from one not seen yet', () => {
  expect(suspectAt(13, '', 8)).toBeUndefined()
  expect(suspectAt(11, '', 8)).toBe('1.1.0')
  expect(suspectAt(11, '', 10)).toBeUndefined()
})
