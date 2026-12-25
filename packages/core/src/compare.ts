import type { LayerTimes, RouteCompare, RouteSide } from '@vitthas/contracts'
import { LAYERS } from '@vitthas/semantics'

/** Summary numbers of a set of requests, enough to tell a real difference from another set apart from chance */
export type Sample = {
  count: number
  failures: number
  /**
   * Every time value comes from successful requests. Failed or rejected ones often end early or wait until they time out,
   * so counting them would make a new error look like a faster route.
   */
  successes: number
  p95: number
  /** Mean and variance of ln(duration). Latency has a long tail, so sets are compared by ratio and not by difference. */
  logMean: number
  logVariance: number
  /** Average time per request */
  layers: LayerTimes
}

export const EMPTY_SAMPLE: Sample = {
  count: 0,
  failures: 0,
  successes: 0,
  p95: 0,
  logMean: 0,
  logVariance: 0,
  layers: {},
}

/** With fewer than this, the measured variance cannot be trusted */
export const MIN_SAMPLES = 20

/** 99.9% confidence, because every route is checked every minute and even a small chance of error becomes a false alarm every day */
const LATENCY_Z = 3.29
/** It has to be certainly more than 20% slower to be worth reporting */
export const MEANINGFUL_RATIO = Math.log(1.2)
/** When a difference above 50% cannot be ruled out, the answer is unknown and not unchanged */
const UNNOTICED_RATIO = Math.log(1.5)
/** A route that answers in a few milliseconds can get several times slower without anyone noticing */
const MEANINGFUL_MS = 10

/** 99% confidence */
const ERROR_Z = 2.58
/** Once or twice in the first requests can be chance, even though the share looks high */
const MIN_FAILURES = 5
export const MEANINGFUL_ERROR_RATE = 0.01
const UNNOTICED_ERROR_RATE = 0.1

export type LatencyChange = 'slower' | 'faster' | 'same' | 'unsure'
export type ErrorChange = 'more' | 'same' | 'unsure'

/** Welch confidence interval of the ratio of time after to before, in ln units */
export function judgeLatency(before: Sample, after: Sample): LatencyChange {
  const [n1, n2] = [before.successes, after.successes]
  if (n1 < MIN_SAMPLES || n2 < MIN_SAMPLES) return 'unsure'
  const change = after.logMean - before.logMean
  const margin = LATENCY_Z * Math.sqrt(before.logVariance / n1 + after.logVariance / n2)
  const [low, high] = [change - margin, change + margin]
  if (low > MEANINGFUL_RATIO && after.p95 - before.p95 >= MEANINGFUL_MS) return 'slower'
  if (high < -MEANINGFUL_RATIO && before.p95 - after.p95 >= MEANINGFUL_MS) return 'faster'
  return Math.max(Math.abs(low), Math.abs(high)) < UNNOTICED_RATIO ? 'same' : 'unsure'
}

/** How many requests something happened to, out of all of them */
export type Share = Pick<Sample, 'count' | 'failures'>

/** Wilson confidence interval. Works with 0 failures or few requests. */
function wilson({ count, failures }: Share) {
  const rate = failures / count
  const z2 = ERROR_Z ** 2 / count
  const center = rate + z2 / 2
  const spread = ERROR_Z * Math.sqrt((rate * (1 - rate)) / count + z2 / (4 * count))
  return { rate, low: (center - spread) / (1 + z2), high: (center + spread) / (1 + z2) }
}

/** Newcombe confidence interval of the difference between failure rates */
export function judgeErrors(before: Share, after: Share): ErrorChange {
  if (before.count === 0 || after.count === 0) return 'unsure'
  const [a, b] = [wilson(before), wilson(after)]
  const change = b.rate - a.rate
  const low = change - Math.hypot(b.rate - b.low, a.high - a.rate)
  const high = change + Math.hypot(b.high - b.rate, a.rate - a.low)
  if (low > MEANINGFUL_ERROR_RATE && after.failures >= MIN_FAILURES) return 'more'
  return high < UNNOTICED_ERROR_RATE ? 'same' : 'unsure'
}

/**
 * The highest chance of seeing `seen` out of `total` by accident when the usual share is `usual`, which is below what was seen.
 * This is the Chernoff upper bound, which works for a handful of requests and for hundreds of thousands.
 */
export function chanceOf(seen: number, total: number, usual: number) {
  const rate = seen / total
  const weigh = (a: number, b: number) => (a === 0 ? 0 : a * Math.log(a / b))
  return Math.exp(-total * (weigh(rate, usual) + weigh(1 - rate, 1 - usual)))
}

function verdictOf(errors: ErrorChange, latency: LatencyChange): RouteCompare['verdict'] {
  if (errors === 'more') return 'errors'
  if (latency === 'slower' || latency === 'faster') return latency
  return errors === 'unsure' || latency === 'unsure' ? 'unsure' : 'same'
}

/** The layer whose average time changed the most */
function topLayerOf(before: LayerTimes, after: LayerTimes) {
  const deltas = LAYERS.map((layer) => ({ layer, delta: (after[layer] ?? 0) - (before[layer] ?? 0) }))
  return deltas.reduce((top, next) => (Math.abs(next.delta) > Math.abs(top.delta) ? next : top))
}

const toSide = ({ count, failures, p95, layers }: Sample): RouteSide => ({
  count,
  p95,
  errorRate: count > 0 ? failures / count : 0,
  layers,
})

export type Comparison = Pick<RouteCompare, 'before' | 'after' | 'verdict' | 'topLayer' | 'topLayerDelta'> & {
  latency: LatencyChange
  errors: ErrorChange
}

/** Slower, failing more, or both */
export const isWorse = ({ latency, errors }: Pick<Comparison, 'latency' | 'errors'>) =>
  latency === 'slower' || errors === 'more'

export function compareSamples(before: Sample, after: Sample): Comparison {
  const latency = judgeLatency(before, after)
  const errors = judgeErrors(before, after)
  const { layer, delta } = topLayerOf(before.layers, after.layers)
  return {
    before: toSide(before),
    after: toSide(after),
    verdict: verdictOf(errors, latency),
    topLayer: layer,
    topLayerDelta: delta,
    latency,
    errors,
  }
}
