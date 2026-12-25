import type { Range } from '@vitthas/contracts'
import { ms } from '@vitthas/core/format'
import { MIN } from './duration'

export { dateTime, day, minutes, ms, percent, time, timeSec } from '@vitthas/core/format'

export function ago(ts: number, now = Date.now()) {
  const m = Math.floor((now - ts) / MIN)
  if (m < 1) return 'เมื่อสักครู่'
  if (m < 60) return `${m} นาทีที่แล้ว`
  if (m < 24 * 60) return `${Math.floor(m / 60)} ชม.ที่แล้ว`
  return `${Math.floor(m / (24 * 60))} วันที่แล้ว`
}

export const int = (n: number) =>
  Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, ',')

export const times = (ratio: number) => `${ratio.toFixed(1)} เท่า`
export const RANGE_LABELS: Record<Range, string> = {
  '1h': '1 ชั่วโมงล่าสุด',
  '6h': '6 ชั่วโมงล่าสุด',
  '24h': '24 ชั่วโมงล่าสุด',
}
export const signedMs = (n: number) => `${n > 0 ? '+' : '−'}${ms(Math.abs(n))}`
