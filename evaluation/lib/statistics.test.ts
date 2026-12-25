import { describe, expect, test } from 'bun:test'
import { estimate, median, shuffled, wilcoxon } from './statistics'

describe('estimate', () => {
  test('gives the 95% confidence interval of a t distribution', () => {
    const { mean, low, high } = estimate([1, 2, 3, 4, 5])
    expect(mean).toBe(3)
    expect(low).toBeCloseTo(1.037, 3)
    expect(high).toBeCloseTo(4.963, 3)
  })

  test('has no interval for a single value', () => {
    expect(estimate([7])).toEqual({ mean: 7, low: Number.NaN, high: Number.NaN })
  })
})

test('the median of an even count lies between the two middle values', () => {
  expect(median([9, 1, 3, 5])).toBe(4)
  expect(median([9, 1, 3])).toBe(3)
})

test('shuffling loses nothing and leaves the original alone', () => {
  const items = [1, 2, 3, 4]
  const result = shuffled(items, () => 0)
  expect(result).not.toEqual(items)
  expect(result.toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4])
  expect(items).toEqual([1, 2, 3, 4])
})

describe('wilcoxon', () => {
  // The example in the R manual for wilcox.test, which gives V = 40 and p = 0.03906
  test('agrees with R', () => {
    const before = [1.83, 0.5, 1.62, 2.48, 1.68, 1.88, 1.55, 3.06, 1.3]
    const after = [0.878, 0.647, 0.598, 2.05, 1.06, 1.29, 1.06, 3.14, 1.29]
    expect(wilcoxon(before.map((value, i) => value - after[i]!))).toBeCloseTo(0.03906, 5)
  })

  test('gives p = 1 when nothing differs', () => {
    expect(wilcoxon([0, 0, 0])).toBe(1)
  })
})
