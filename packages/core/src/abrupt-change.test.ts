import { describe, expect, test } from 'bun:test'
import { abruptChanges, type Slice } from './abrupt-change'

const SPREAD = 11
/** One request per slice. `valueAt` gets how far into the period it is, from 0 to 1. */
const slices = (count: number, valueAt: (progress: number, index: number) => number): Slice[] =>
  Array.from({ length: count }, (_, at) => {
    const value = valueAt(at / count, at)
    return { at, count: 1, sum: value, squares: value ** 2 }
  })

/** Requests around the median `msAt`, some half as fast and some almost twice */
const speeds = (count: number, msAt: (progress: number) => number) =>
  slices(count, (progress, index) => Math.log(msAt(progress)) + ((index * 7) % SPREAD) / SPREAD - 0.5)
const speedChanges = (count: number, msAt: (progress: number) => number) =>
  abruptChanges(speeds(count, msAt), Math.log(1.2)).map(({ at }) => at)

describe('the moments when a route suddenly changed', () => {
  test('a route that stays the same has none', () => {
    expect(speedChanges(400, () => 100)).toEqual([])
    expect(speedChanges(400, (progress) => (progress < 0.5 ? 100 : 110))).toEqual([])
  })

  test('an outage has a beginning and an end', () => {
    expect(speedChanges(400, (progress) => (progress >= 0.5 && progress < 0.6 ? 2_000 : 100))).toEqual([
      200, 240,
    ])
  })

  test('an outage is visible after its first few requests', () => {
    expect(speedChanges(106, (progress) => (progress < 100 / 106 ? 100 : 2_000))).toEqual([100])
  })

  test('getting slower little by little, like a memory leak, is not sudden', () => {
    expect(speedChanges(400, (progress) => 100 * (1 + 4 * progress))).toEqual([])
  })

  test('says whether it became better or worse', () => {
    const changes = abruptChanges(
      speeds(300, (progress) => (progress < 1 / 3 || progress >= 2 / 3 ? 100 : 400)),
      Math.log(1.2),
    )
    expect(changes.map(({ before, after }) => after > before)).toEqual([true, false])
  })

  test('failures count too, unless they were there all along', () => {
    const failing = (from: number) =>
      abruptChanges(
        slices(300, (_, index) => Number(index >= from && index % 6 === 0)),
        0.01,
      ).map(({ at }) => at)
    expect(failing(0)).toEqual([])
    expect(failing(180)).toEqual([180])
  })
})
