import type { Range } from '@vitthas/contracts'
import { ms } from '@vitthas/core/format'
import { viewerClock } from './time-zone'

export { count, int, minutes, ms, percent } from '@vitthas/core/format'

export const time = (ts: number) => viewerClock().time(ts)
export const timeSec = (ts: number) => viewerClock().timeSec(ts)
export const day = (ts: number) => viewerClock().day(ts)
export const dateTime = (ts: number) => viewerClock().dateTime(ts)

export const times = (ratio: number) => `${ratio.toFixed(1)}×`
export const RANGE_LABELS: Record<Range, string> = {
  '1h': 'Last hour',
  '6h': 'Last 6 hours',
  '24h': 'Last 24 hours',
}
export const signedMs = (n: number) => `${n > 0 ? '+' : '−'}${ms(Math.abs(n))}`
