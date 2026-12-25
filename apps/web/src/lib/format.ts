import type { Range } from '@vitthas/contracts'
import { ms } from '@vitthas/core/format'

export { count, dateTime, day, int, minutes, ms, percent, time, timeSec } from '@vitthas/core/format'

export const times = (ratio: number) => `${ratio.toFixed(1)}×`
export const RANGE_LABELS: Record<Range, string> = {
  '1h': 'Last hour',
  '6h': 'Last 6 hours',
  '24h': 'Last 24 hours',
}
export const signedMs = (n: number) => `${n > 0 ? '+' : '−'}${ms(Math.abs(n))}`
