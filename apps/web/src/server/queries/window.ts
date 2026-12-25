import type { Range } from '@vitthas/contracts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const RANGES: Record<Range, { ms: number; bucketMs: number }> = {
  '1h': { ms: HOUR, bucketMs: 3 * MINUTE },
  '6h': { ms: 6 * HOUR, bucketMs: 10 * MINUTE },
  '24h': { ms: 24 * HOUR, bucketMs: 30 * MINUTE },
}

/** ช่วงเวลา [from, to) */
export type Window = { from: number; to: number }
export type TimeBuckets = Window & { bucketMs: number; buckets: number }

/** แบ่งช่วงเวลาตามนาฬิกา แท่งกราฟจึงไม่เปลี่ยนค่าย้อนหลังทุกครั้งที่รีเฟรช แท่งสุดท้ายคือช่วงที่ยังไม่จบ */
export function windowOf(range: Range, now = Date.now()): TimeBuckets {
  const { ms, bucketMs } = RANGES[range]
  const buckets = ms / bucketMs
  const lastBucket = Math.floor(now / bucketMs) * bucketMs
  return { from: lastBucket - (buckets - 1) * bucketMs, to: now, bucketMs, buckets }
}

/** ลำดับแท่งของจุดเวลา ค่าที่อยู่นอกช่วงได้ลำดับที่ไม่มีแท่ง */
export const slotOf = (column: string, { from, bucketMs }: TimeBuckets) =>
  `toInt64(floor((toUnixTimestamp64Milli(${column}) - ${from}) / ${bucketMs}))`

/** ช่วงก่อนหน้าที่ยาวเท่ากัน */
export const previousWindow = ({ from, to }: Window): Window => ({ from: from - (to - from), to: from })
