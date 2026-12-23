import { HOUR, MIN, NOW } from '~/lib/clock'
import type { Bucket, LayerTimes, Range, Stats, TraceSummary } from '~/schemas'
import { emptyLayers } from './traces'

/* ของจริงคือ query ใน ClickHouse ที่นี่คำนวณจาก trace ชุดเดียวกันเพื่อให้ทุกหน้าได้ตัวเลขตรงกัน */

export const RANGE: Record<Range, { ms: number; bucketMs: number }> = {
  '1h': { ms: HOUR, bucketMs: 3 * MIN },
  '6h': { ms: 6 * HOUR, bucketMs: 10 * MIN },
  '24h': { ms: 24 * HOUR, bucketMs: 30 * MIN },
}

export const isJob = (t: Pick<TraceSummary, 'method'>) => t.method === 'JOB'

export function quantile(values: number[], q: number) {
  if (!values.length) return 0
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]
}

type Measured = Pick<TraceSummary, 'duration' | 'failed' | 'layers'>

export function statsOf(items: Measured[]): Stats {
  const durations = items.map((t) => t.duration)
  return {
    count: items.length,
    p50: quantile(durations, 0.5),
    p95: quantile(durations, 0.95),
    errorRate: items.length ? items.filter((t) => t.failed).length / items.length : 0,
  }
}

/** เวลาเฉลี่ยต่อคำขอที่ใช้ในแต่ละชั้น (self time) */
export function meanLayers(items: Measured[]): LayerTimes {
  const out = emptyLayers()
  const layers = Object.keys(out) as (keyof LayerTimes)[]
  for (const t of items) for (const l of layers) out[l] += t.layers[l] / items.length
  return out
}

/** แบ่งรายการเป็นช่วงเวลาเท่า ๆ กันจนถึงปัจจุบัน */
export function slotsOf<T extends { ts: number }>(items: T[], ms: number, slotMs: number) {
  const count = Math.floor(ms / slotMs)
  const from = NOW - count * slotMs
  const slots = Array.from({ length: count }, (_, i) => ({ ts: from + i * slotMs, items: [] as T[] }))
  for (const item of items) {
    if (item.ts > from) slots[Math.min(count - 1, Math.floor((item.ts - from) / slotMs))].items.push(item)
  }
  return slots
}

export function bucketsOf(items: TraceSummary[], range: Range): Bucket[] {
  const { ms, bucketMs } = RANGE[range]
  return slotsOf(items, ms, bucketMs).map(({ ts, items: own }) => {
    const s = statsOf(own)
    return {
      ts,
      count: s.count,
      errors: own.filter((t) => t.failed).length,
      p50: s.count ? s.p50 : null,
      p95: s.count ? s.p95 : null,
    }
  })
}

export function trendOf(items: TraceSummary[], range: Range, points = 12) {
  const { ms } = RANGE[range]
  return slotsOf(items, ms, ms / points).map(({ items: own }) =>
    own.length
      ? quantile(
          own.map((t) => t.duration),
          0.95,
        )
      : null,
  )
}
