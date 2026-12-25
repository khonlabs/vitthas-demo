import type { Range } from '@vitthas/contracts'
import { ms } from '@vitthas/core/format'
import { MIN } from './duration'

export { count, dateTime, day, int, minutes, ms, percent, time, timeSec } from '@vitthas/core/format'

export function ago(ts: number, now = Date.now()) {
  const m = Math.floor((now - ts) / MIN)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ago`
  return `${Math.floor(m / (24 * 60))}d ago`
}

export const times = (ratio: number) => `${ratio.toFixed(1)}×`
export const RANGE_LABELS: Record<Range, string> = {
  '1h': 'Last hour',
  '6h': 'Last 6 hours',
  '24h': 'Last 24 hours',
}
export const signedMs = (n: number) => `${n > 0 ? '+' : '−'}${ms(Math.abs(n))}`
