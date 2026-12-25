/*
 * The web app, issue titles and alert messages written by the worker share these formats.
 * Times are always in Thailand time (UTC+7), so the server and the browser show the same text.
 */

export const int = (n: number) =>
  Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, ',')

/** "1 request", "1,240 requests" */
export const count = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n === 1 ? one : many}`

export function ms(n: number) {
  if (n === 0) return '0 ms'
  if (n < 0.1) return `${Math.max(1, Math.round(n * 1000))} µs`
  if (n >= 1000) return `${(n / 1000).toFixed(2)} s`
  return n >= 10 ? `${Math.round(n)} ms` : `${n.toFixed(1)} ms`
}

export const percent = (ratio: number) => `${(ratio * 100).toFixed(ratio > 0 && ratio < 0.1 ? 1 : 0)}%`

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const p2 = (n: number) => String(n).padStart(2, '0')
const bkk = (ts: number) => new Date(ts + 7 * 3_600_000)

export const time = (ts: number) => `${p2(bkk(ts).getUTCHours())}:${p2(bkk(ts).getUTCMinutes())}`
export const timeSec = (ts: number) => `${time(ts)}:${p2(bkk(ts).getUTCSeconds())}`
export const day = (ts: number) => `${bkk(ts).getUTCDate()} ${MONTHS[bkk(ts).getUTCMonth()]}`
export const dateTime = (ts: number) => `${day(ts)} ${time(ts)}`

export const minutes = (m: number) => (m % 60 === 0 ? count(m / 60, 'hour') : count(m, 'minute'))
