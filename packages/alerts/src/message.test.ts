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
    name: 'Slow products',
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
  rule: { name: 'New ones', metric: 'newError', routeId: null, route: null, threshold: 1, windowMinutes: 15 },
  errors: titles.map((title, index) => ({ title, fingerprint: `f${index}` })),
})
const text = (overrides?: Partial<AlertNotice>, publicUrl?: string) =>
  toText(composeMessage(notice(overrides), publicUrl))

test('the first message gives the value, the time with its zone, the deploy before it, and a link to the right page', () => {
  expect(text({}, 'https://vitthas.example.com')).toBe(
    [
      'Slow products: p95 above 300 ms',
      'Talad Shop, GET /products',
      'p95 above 300 ms over 15 minutes, since 25 Dec 07:02 UTC. Highest 512 ms.',
      'catalog-api 2.4.0 was deployed before that, at 06:57.',
      'https://vitthas.example.com/routes/a1b2?project=talad-shop',
    ].join('\n'),
  )
})

test('the recovery message says how long it lasted, without a link when the system does not know its own address', () => {
  expect(text({ event: 'recovered', incident: { start: AT, end: AT + 23 * MIN, peak: 512.4 } })).toBe(
    [
      'Slow products: back to normal',
      'Talad Shop, GET /products',
      'Above the limit from 25 Dec 07:02 to 25 Dec 07:25 UTC. Highest 512 ms.',
    ].join('\n'),
  )
})

test('something that ended before the system could check says in one message that it is back to normal', () => {
  const lines = text({ incident: { start: AT, end: AT + 23 * MIN, peak: 512.4 } }).split('\n')
  expect(lines[0]).toBe('Slow products: p95 above 300 ms')
  expect(lines).toContain('It is back to normal now.')
})

test('new errors are named, with a direct link when there is only one', () => {
  expect(text(newErrors('TypeError: boom'), 'http://localhost:3000')).toBe(
    [
      'New ones: 1 new error',
      'Talad Shop, all routes',
      '• TypeError: boom',
      'http://localhost:3000/errors/f0?project=talad-shop',
    ].join('\n'),
  )
  const many = text(newErrors(...Array.from({ length: 8 }, (_, i) => `E${i}`)), 'http://localhost:3000')
  expect(many).toContain('• E4\nand 3 more\nhttp://localhost:3000/errors?project=talad-shop')
})

test('a route id made only of digits is still text when the web app reads it from the link', () => {
  const rule = { ...notice().rule, metric: 'errorRate', threshold: 5, routeId: '12345678' } as const
  const { url } = composeMessage(notice({ rule }), 'http://localhost:3000')
  expect(new URL(url!).searchParams.get('route')).toBe('"12345678"')
})

test('error text cannot inject HTML into the email', () => {
  const html = toHtml(composeMessage(notice(newErrors('Error: <img src=x onerror=alert(1)>')), undefined))
  expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  expect(html).not.toContain('<img')
})
