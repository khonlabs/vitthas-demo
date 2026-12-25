/* The web app, issue titles and alert messages written by the worker share these formats. */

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

/** Writes points in time for one time zone. Without a name, that is the zone of this machine. */
export function clockIn(timeZone?: string) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  })
  // Put together here and not by Intl, whose order and punctuation differ between browsers and versions
  const read = (ts: number) =>
    Object.fromEntries(format.formatToParts(ts).map(({ type, value }) => [type, value])) as Record<
      Intl.DateTimeFormatPartTypes,
      string
    >
  const time = (ts: number) => {
    const { hour, minute } = read(ts)
    return `${hour}:${minute}`
  }
  const day = (ts: number) => {
    const at = read(ts)
    return `${at.day} ${at.month}`
  }
  return {
    time,
    timeSec: (ts: number) => `${time(ts)}:${read(ts).second}`,
    day,
    dateTime: (ts: number) => `${day(ts)} ${time(ts)}`,
    /** Such as "UTC" or "GMT+7". It can change with daylight saving time. */
    zone: (ts: number) => read(ts).timeZoneName,
  }
}
export type Clock = ReturnType<typeof clockIn>

export const minutes = (m: number) => (m % 60 === 0 ? count(m / 60, 'hour') : count(m, 'minute'))
