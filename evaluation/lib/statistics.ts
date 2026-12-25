/** Two-sided t values at 95% confidence, by degrees of freedom starting at 1. */
const T_95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
  2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
]
const NORMAL_95 = 1.96

export type Estimate = { mean: number; low: number; high: number }

export const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

export const standardDeviation = (values: number[]) => {
  const center = mean(values)
  return Math.sqrt(values.reduce((sum, value) => sum + (value - center) ** 2, 0) / (values.length - 1))
}

/** Mean with a 95% t confidence interval. For paired measurements, pass the differences. */
export function estimate(values: number[]): Estimate {
  const center = mean(values)
  if (values.length < 2) return { mean: center, low: Number.NaN, high: Number.NaN }
  const margin =
    ((T_95[values.length - 2] ?? NORMAL_95) * standardDeviation(values)) / Math.sqrt(values.length)
  return { mean: center, low: center - margin, high: center + margin }
}

export function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = sorted.length / 2
  return (sorted[Math.floor(middle)]! + sorted[Math.ceil(middle) - 1]!) / 2
}

/** Measurements need a random order, or drift of the machine would always land on the same variant. */
export function shuffled<T>(items: readonly T[], random = Math.random) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

/**
 * Exact two-sided p of the Wilcoxon signed-rank test. Works for small groups without assuming normal differences.
 * Zero differences are dropped and ties share their average rank.
 */
export function wilcoxon(differences: number[]) {
  const sorted = differences.filter((d) => d !== 0).toSorted((a, b) => Math.abs(a) - Math.abs(b))
  // Doubled, so that average ranks stay whole numbers.
  const ranks = sorted.map((d) => {
    const ties = sorted.flatMap((other, i) => (Math.abs(other) === Math.abs(d) ? [i + 1] : []))
    return ties[0]! + ties.at(-1)!
  })
  const positive = ranks.reduce((sum, rank, i) => (sorted[i]! > 0 ? sum + rank : sum), 0)
  const total = ranks.reduce((sum, rank) => sum + rank, 0)
  let ways = [1]
  for (const rank of ranks) {
    const next = Array.from({ length: ways.length + rank }, () => 0)
    ways.forEach((count, sum) => {
      next[sum]! += count
      next[sum + rank]! += count
    })
    ways = next
  }
  const extreme = Math.min(positive, total - positive)
  const tail = ways.slice(0, extreme + 1).reduce((sum, count) => sum + count, 0)
  return Math.min(1, (2 * tail) / 2 ** ranks.length)
}
