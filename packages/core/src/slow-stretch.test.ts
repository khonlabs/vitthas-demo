import { describe, expect, test } from 'bun:test'
import { type SlowCount, slowStretches } from './slow-stretch'

const MINUTE = 60_000

/** One entry per minute. `slowAt` tells how many of the requests in that minute were slow. */
const minutes = (count: number, total: number, slowAt: (minute: number) => number): SlowCount[] =>
  Array.from({ length: count }, (_, minute) => ({
    total,
    slow: slowAt(minute),
    firstSlow: minute * MINUTE,
    lastSlow: minute * MINUTE + MINUTE - 1,
  }))

describe('the stretches in which a route was mostly slow', () => {
  test('an outage counts as soon as it has lasted two minutes, however long the route was fine before', () => {
    expect(slowStretches(minutes(601, 30, (minute) => (minute >= 600 ? 30 : 0)))).toEqual([])
    expect(slowStretches(minutes(603, 30, (minute) => (minute >= 600 ? 30 : 0)))).toEqual([
      { from: 600 * MINUTE, to: 603 * MINUTE - 1, total: 90, slow: 90 },
    ])
  })

  test('every outage is a stretch of its own, without the good time in between', () => {
    const slowAt = (minute: number) =>
      (minute >= 100 && minute < 110) || (minute >= 500 && minute < 505) ? 25 : 0
    expect(slowStretches(minutes(720, 30, slowAt))).toMatchObject([
      { from: 100 * MINUTE, total: 300 },
      { from: 500 * MINUTE, total: 150 },
    ])
  })

  test('a route that has always been slow is one long stretch', () => {
    expect(slowStretches(minutes(200, 10, () => 8))).toMatchObject([{ total: 2_000, slow: 1_600 }])
  })

  test('slow requests now and then are normal, even when a few come together', () => {
    expect(slowStretches(minutes(600, 10, (minute) => Number(minute % 5 === 0)))).toEqual([])
    expect(slowStretches(minutes(600, 1, (minute) => Number(minute % 20 < 3)))).toEqual([])
  })

  test('a route with a request every few minutes needs only a few slow ones in a row', () => {
    const rare = minutes(300, 0, () => 0).map((period, minute) =>
      minute % 10 === 0 ? { ...period, total: 1, slow: Number(minute >= 250) } : period,
    )
    expect(slowStretches(rare)).toMatchObject([{ from: 250 * MINUTE, total: 5, slow: 5 }])
  })
})
