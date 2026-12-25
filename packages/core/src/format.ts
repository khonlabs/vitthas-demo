/*
 * หน้าเว็บ ชื่อปัญหา และข้อความแจ้งเตือนที่ worker เขียนใช้รูปแบบเดียวกัน
 * เวลาเป็นเวลาไทย (UTC+7) เสมอ server กับ browser จึงได้ข้อความเดียวกัน
 */

export function ms(n: number) {
  if (n === 0) return '0 ms'
  if (n < 0.1) return `${Math.max(1, Math.round(n * 1000))} µs`
  if (n >= 1000) return `${(n / 1000).toFixed(2)} s`
  return n >= 10 ? `${Math.round(n)} ms` : `${n.toFixed(1)} ms`
}

export const percent = (ratio: number) => `${(ratio * 100).toFixed(ratio > 0 && ratio < 0.1 ? 1 : 0)}%`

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

export const minutes = (m: number) => (m % 60 === 0 ? `${m / 60} ชั่วโมง` : `${Math.round(m)} นาที`)
