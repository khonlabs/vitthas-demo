import type { Range } from '@vitthas/contracts'
import { MIN } from './duration'

/* จัดรูปแบบเองด้วยเวลาไทย (UTC+7) เพื่อให้ server กับ browser ได้ข้อความเดียวกัน */

const MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
]
const p2 = (n: number) => String(n).padStart(2, '0')
const bkk = (ts: number) => new Date(ts + 7 * 3_600_000)

export const time = (ts: number) => `${p2(bkk(ts).getUTCHours())}:${p2(bkk(ts).getUTCMinutes())}`
export const timeSec = (ts: number) => `${time(ts)}:${p2(bkk(ts).getUTCSeconds())}`
export const day = (ts: number) => `${bkk(ts).getUTCDate()} ${MONTHS[bkk(ts).getUTCMonth()]}`
export const dateTime = (ts: number) => `${day(ts)} ${time(ts)}`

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

export function ms(n: number) {
  if (n === 0) return '0 ms'
  if (n < 0.1) return `${Math.max(1, Math.round(n * 1000))} µs`
  if (n >= 1000) return `${(n / 1000).toFixed(2)} s`
  return n >= 10 ? `${Math.round(n)} ms` : `${n.toFixed(1)} ms`
}

export const percent = (ratio: number) => `${(ratio * 100).toFixed(ratio > 0 && ratio < 0.1 ? 1 : 0)}%`
export const times = (ratio: number) => `${ratio.toFixed(1)} เท่า`
export const RANGE_LABELS: Record<Range, string> = {
  '1h': '1 ชั่วโมงล่าสุด',
  '6h': '6 ชั่วโมงล่าสุด',
  '24h': '24 ชั่วโมงล่าสุด',
}
export const minutes = (m: number) => (m % 60 === 0 ? `${m / 60} ชั่วโมง` : `${Math.round(m)} นาที`)
export const signedMs = (n: number) => `${n > 0 ? '+' : '−'}${ms(Math.abs(n))}`
