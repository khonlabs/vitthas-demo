import { expect, test } from 'bun:test'
import type { AlertNotice } from '@vitthas/contracts'
import { composeMessage, toHtml, toText } from './message'

const AT = Date.UTC(2026, 11, 25, 7, 2)
const MIN = 60_000

const notice = (overrides: Partial<AlertNotice> = {}): AlertNotice => ({
  event: 'firing',
  test: false,
  project: { slug: 'talad-shop', name: 'Talad Shop' },
  rule: {
    name: 'หน้าสินค้าช้า',
    metric: 'p95',
    routeId: 'a1b2',
    route: 'GET /products',
    threshold: 300,
    windowMinutes: 15,
  },
  incident: { start: AT, end: null, peak: 512.4 },
  deploys: [{ service: 'catalog-api', version: '2.4.0', ts: AT - 5 * MIN }],
  errors: [],
  ...overrides,
})
const newErrors = (...titles: string[]): Partial<AlertNotice> => ({
  rule: { name: 'ของใหม่', metric: 'newError', routeId: null, route: null, threshold: 1, windowMinutes: 15 },
  errors: titles.map((title, index) => ({ title, fingerprint: `f${index}` })),
})
const text = (overrides?: Partial<AlertNotice>, publicUrl?: string) =>
  toText(composeMessage(notice(overrides), publicUrl))

test('ข้อความตอนเริ่มเกินเกณฑ์บอกค่า เวลาไทย และ deploy ก่อนหน้า พร้อมลิงก์ไปหน้าที่ควรดู', () => {
  expect(text({}, 'https://vitthas.example.com')).toBe(
    [
      'หน้าสินค้าช้า: p95 เกิน 300 ms',
      'Talad Shop, GET /products',
      'p95 เกิน 300 ms ใน 15 นาที ตั้งแต่ 25 ธ.ค. 14:02 น. สูงสุด 512 ms',
      'ก่อนหน้านั้นมี deploy catalog-api 2.4.0 เวลา 13:57 น.',
      'https://vitthas.example.com/routes/a1b2?project=talad-shop',
    ].join('\n'),
  )
})

test('ข้อความตอนกลับมาปกติบอกว่านานแค่ไหน และไม่มีลิงก์เมื่อระบบไม่รู้ที่อยู่ของตัวเอง', () => {
  expect(text({ event: 'recovered', incident: { start: AT, end: AT + 23 * MIN, peak: 512.4 } })).toBe(
    [
      'หน้าสินค้าช้า: กลับมาปกติแล้ว',
      'Talad Shop, GET /products',
      'เกินเกณฑ์ตั้งแต่ 25 ธ.ค. 14:02 ถึง 25 ธ.ค. 14:25 น. สูงสุด 512 ms',
    ].join('\n'),
  )
})

test('เหตุการณ์ที่จบไปก่อนระบบจะได้ตรวจบอกในข้อความเดียวว่ากลับมาปกติแล้ว', () => {
  const lines = text({ incident: { start: AT, end: AT + 23 * MIN, peak: 512.4 } }).split('\n')
  expect(lines[0]).toBe('หน้าสินค้าช้า: p95 เกิน 300 ms')
  expect(lines).toContain('ตอนนี้กลับมาปกติแล้ว')
})

test('ข้อผิดพลาดใหม่บอกชื่อ และลิงก์ไปที่ตัวนั้นเมื่อมีตัวเดียว', () => {
  expect(text(newErrors('TypeError: boom'), 'http://localhost:3000')).toBe(
    [
      'ของใหม่: พบข้อผิดพลาดใหม่ 1 ชนิด',
      'Talad Shop, ทุก route',
      '• TypeError: boom',
      'http://localhost:3000/errors/f0?project=talad-shop',
    ].join('\n'),
  )
  const many = text(newErrors(...Array.from({ length: 8 }, (_, i) => `E${i}`)), 'http://localhost:3000')
  expect(many).toContain('• E4\nและอีก 3 ชนิด\nhttp://localhost:3000/errors?project=talad-shop')
})

test('รหัส route ที่เป็นตัวเลขล้วนยังเป็นข้อความเมื่อหน้าเว็บอ่านจากลิงก์', () => {
  const rule = { ...notice().rule, metric: 'errorRate', threshold: 5, routeId: '12345678' } as const
  const { url } = composeMessage(notice({ rule }), 'http://localhost:3000')
  expect(new URL(url!).searchParams.get('route')).toBe('"12345678"')
})

test('ข้อความของข้อผิดพลาดแทรก HTML ในอีเมลไม่ได้', () => {
  const html = toHtml(composeMessage(notice(newErrors('Error: <img src=x onerror=alert(1)>')), undefined))
  expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  expect(html).not.toContain('<img')
})
