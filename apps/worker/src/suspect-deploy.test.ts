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

test('โทษ deploy ล่าสุดก่อนที่ข้อผิดพลาดจะเกิด', () => {
  expect(suspectAt(9)).toBeUndefined()
  expect(suspectAt(11)).toBe('1.1.0')
  expect(suspectAt(21)).toBe('1.2.0')
})

test('รู้เวอร์ชันของเครื่องที่เกิดเหตุก็ใช้เวอร์ชันนั้น แม้เวอร์ชันใหม่กว่าเริ่มทำงานแล้ว', () => {
  expect(suspectAt(20.5, '1.1.0', -20)).toBe('1.1.0')
  expect(suspectAt(20.5, '1.0.0')).toBeUndefined()
  expect(suspectAt(19.9, '1.2.0')).toBe('1.2.0')
})

test('ไม่โทษ deploy ที่ผ่านมาเกินหนึ่งวัน', () => {
  expect(suspectAt(43, '', -100)).toBe('1.2.0')
  expect(suspectAt(45, '', -100)).toBeUndefined()
})

test('สังเกตก่อน deploy ไม่นานพอ ยังบอกไม่ได้ว่าข้อผิดพลาดเพิ่งมีหรือแค่ยังไม่เคยเห็น', () => {
  expect(suspectAt(13, '', 8)).toBeUndefined()
  expect(suspectAt(11, '', 8)).toBe('1.1.0')
  expect(suspectAt(11, '', 10)).toBeUndefined()
})
