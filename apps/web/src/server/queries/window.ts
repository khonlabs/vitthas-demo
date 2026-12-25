import type { Range } from '@vitthas/contracts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const RANGES: Record<Range, { ms: number; bucketMs: number }> = {
  '1h': { ms: HOUR, bucketMs: 3 * MINUTE },
  '6h': { ms: 6 * HOUR, bucketMs: 10 * MINUTE },
  '24h': { ms: 24 * HOUR, bucketMs: 30 * MINUTE },
}

/** A time range [from, to). */
export type Window = { from: number; to: number }
export type TimeBuckets = Window & { bucketMs: number; buckets: number }

/** Splits a range on clock times, so bars don't change on every refresh. The last bar is the period still running. */
export function windowOf(range: Range, now = Date.now()): TimeBuckets {
  const { ms, bucketMs } = RANGES[range]
  const buckets = ms / bucketMs
  const lastBucket = Math.floor(now / bucketMs) * bucketMs
  return { from: lastBucket - (buckets - 1) * bucketMs, to: now, bucketMs, buckets }
}

/** The index of the bucket for a point in time. A time outside the range gets an index without a bucket. */
export const slotOf = (column: string, { from, bucketMs }: TimeBuckets) =>
  `toInt64(floor((toUnixTimestamp64Milli(${column}) - ${from}) / ${bucketMs}))`

/** The preceding range of the same length. */
export const previousWindow = ({ from, to }: Window): Window => ({ from: from - (to - from), to: from })
