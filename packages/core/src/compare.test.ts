import { describe, expect, test } from 'bun:test'
import { compareSamples, EMPTY_SAMPLE, type Sample } from './compare'
import { compareWindows } from './compare-window'

/** Log-normal latency around the median `ms` */
const sample = (count: number, ms: number, { failures = 0, sigma = 0.35 } = {}): Sample => ({
  count,
  failures,
  successes: count - failures,
  p95: ms * Math.exp(1.645 * sigma),
  logMean: Math.log(ms),
  logVariance: sigma ** 2,
  layers: { handler: 5, db: ms - 5 },
})
const verdict = (before: Sample, after: Sample) => compareSamples(before, after).verdict

describe('deciding whether a route really changed', () => {
  test('a clear slowdown or speedup shows up with few requests', () => {
    expect(verdict(sample(25, 40), sample(25, 120))).toBe('slower')
    expect(verdict(sample(25, 120), sample(25, 40))).toBe('faster')
  })

  test('too few requests are reported as unknown, not as unchanged', () => {
    expect(verdict(sample(8, 40), sample(8, 400))).toBe('unsure')
    expect(verdict(EMPTY_SAMPLE, sample(500, 40))).toBe('unsure')
    expect(verdict(sample(25, 40, { sigma: 0.8 }), sample(25, 55, { sigma: 0.8 }))).toBe('unsure')
  })

  test('a small difference is not a change, even with enough requests to measure it', () => {
    expect(verdict(sample(50_000, 100), sample(50_000, 108))).toBe('same')
    expect(verdict(sample(5_000, 1), sample(5_000, 3))).not.toBe('slower')
  })

  test('failing more often matters more than a change in time', () => {
    expect(verdict(sample(200, 40), sample(200, 120, { failures: 30 }))).toBe('errors')
  })

  test('a single failure in the first few requests is not an issue yet', () => {
    expect(verdict(sample(400, 40, { failures: 4 }), sample(3, 40, { failures: 1 }))).toBe('unsure')
    expect(verdict(sample(400, 40, { failures: 4 }), sample(400, 40, { failures: 7 }))).toBe('same')
  })

  test('names the layer whose time changed the most, with the difference', () => {
    expect(compareSamples(sample(100, 40), sample(100, 120))).toMatchObject({
      topLayer: 'db',
      topLayerDelta: 80,
    })
  })
})

describe('the periods to compare', () => {
  const HOUR = 3_600_000
  const deployedAt = 1_000 * HOUR

  test('a wide period stops at the neighboring deploy, so issues of other deploys do not leak in', () => {
    const [near, wide] = compareWindows(deployedAt, [deployedAt - 5 * HOUR, deployedAt + 9 * HOUR], Infinity)
    expect([near?.from, near?.to]).toEqual([deployedAt - 2 * HOUR, deployedAt + 2 * HOUR])
    expect([wide?.from, wide?.to]).toEqual([deployedAt - 5 * HOUR, deployedAt + 9 * HOUR])
  })

  test('there is no wide period when it cannot grow, and it never reads past the current time', () => {
    const now = deployedAt + HOUR
    expect(compareWindows(deployedAt, [deployedAt - HOUR], now)).toEqual([
      expect.objectContaining({ from: deployedAt - 2 * HOUR, to: now }),
    ])
  })
})
