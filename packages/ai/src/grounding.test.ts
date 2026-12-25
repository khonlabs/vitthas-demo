import { describe, expect, test } from 'bun:test'
import { inventedIn } from './grounding'

const FACTS = [
  'The p95 of GET /orders was 118 ms before the deploy, measured on 341 requests, and 2.14 s after it, measured on 295 requests. Up 2.02 s, a 1714% change, to 18.1 times the original.',
  'Deploy of orders-api: version v2.14.0, replacing v2.13.4. Files changed: src/orders/orders.repository.ts',
  'Code locations, starting where it failed: PricingService.applyCoupon (src/pricing/pricing.service.ts:48)',
  'query: SELECT * FROM order_items WHERE order_id = ?',
].join('\n')

const invented = (text: string) => inventedIn(text, FACTS, { names: 'all' })

describe('numbers', () => {
  test.each([
    'The p95 rose from 118 ms to 2.14 s',
    'The p95 rose from 118 to 2,140 milliseconds.',
    'It is about 18 times slower over 295 requests',
    'It takes 2.1 seconds now, up from 118ms',
    'The 95th percentile grew 18-fold, i.e. 18x',
    'It fails on line 48 of `pricing.service.ts`.',
    'Run 1 query instead of N+1 and/or cache it',
  ])('pass when they match the evidence or are rounded correctly: %s', (text) => {
    expect(invented(text)).toEqual([])
  })

  test.each([
    ['It slowed to 3.5 s', '3.5 s'],
    ['It slowed to 2.14 ms', '2.14 ms'],
    ['It is 118% slower', '118%'],
    ['It happened 118 times', '118 times'],
    ['It slowed to 2.143 s', '2.143 s'],
    ['It takes 100-200 ms', '100-200'],
    ['It affected 5,000 users', '5,000'],
  ])('fail when the value or unit does not match: %s', (text, wrong) => {
    expect(invented(text)).toEqual([wrong])
  })

  test('fail when rounding changes the meaning', () => {
    expect(inventedIn('It is 2 times slower', 'to 1.5 times the original', { names: 'all' })).toEqual([
      '2 times',
    ])
  })

  test('may say "more than" when the real value is just above', () => {
    const wrongIn = (text: string) => inventedIn(text, 'to 5.6 times the original', { names: 'all' })
    expect(wrongIn('It is more than 5 times slower')).toEqual([])
    expect(wrongIn('It is more than 3 times slower')).toEqual(['more than 3 times'])
    expect(wrongIn('It is over 7 times slower')).toEqual(['over 7 times'])
  })

  test('may round down to a round number after "over"', () => {
    const wrongIn = (text: string) => inventedIn(text, 'took 166 ms', { names: 'all' })
    expect(wrongIn('It takes over 160 ms')).toEqual([])
    expect(wrongIn('It takes over 100 ms')).toEqual([])
    expect(wrongIn('It takes over 50 ms')).toEqual(['over 50 ms'])
    expect(wrongIn('It takes over 200 ms')).toEqual(['over 200 ms'])
  })

  test('a count is not a comparison, though both say "times"', () => {
    const wrongIn = (text: string) =>
      inventedIn(text, 'one request ran the same query 23 times', { names: 'all' })
    expect(wrongIn('The query runs 23 times')).toEqual([])
    expect(wrongIn('The request is 23 times slower')).toEqual(['23 times'])
  })
})

describe('names in code', () => {
  test.each([
    'It got slower after deploying `v2.14.0`, which changed `orders.repository.ts`',
    'It fails in `PricingService.applyCoupon()` at src/pricing/pricing.service.ts:48.',
    'It fails in PricingService.applyCoupon(), which reads the coupon',
    'It repeats `select * from order_items where order_id = ?`',
    "The applyCoupon function reads a value that isn't there",
  ])('pass when they are in the evidence: %s', (text) => {
    expect(invented(text)).toEqual([])
  })

  test.each([
    ['Fix src/orders/orders.controller.ts', 'src/orders/orders.controller.ts'],
    ['It started after deploying v2.1', 'v2.1'],
    ['The `customers` table has no index', 'customers'],
    ['CouponService.find returns nothing', 'CouponService.find'],
    ['According to E2 it started after the deploy', 'E2'],
  ])('fail when they are not in the evidence: %s', (text, wrong) => {
    expect(invented(text)).toEqual([wrong])
  })

  test('advice may mention language features but not files that are not in the evidence', () => {
    const advice = (text: string) => inventedIn(text, FACTS, { names: 'places' })
    expect(advice('Combine them with `WHERE order_id = ANY($1)` and use `Promise.all`')).toEqual([])
    expect(advice('Open `src/orders/dataloader.ts` and fix it')).toEqual(['src/orders/dataloader.ts'])
  })
})
