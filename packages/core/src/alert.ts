import type { AlertCondition, AlertIncident, AlertMetric } from '@vitthas/contracts'
import { count, minutes, ms } from './format'

/** The value of a rule at one moment, from the preceding windowMinutes. Null means too little data to know. */
export type AlertPoint = { ts: number; value: number | null }

/** With fewer requests than this, p95 is just the single slowest request */
const MIN_REQUESTS = 20
/** This many failures are real, even if the route gets fewer than MIN_REQUESTS */
const MIN_FAILURES = 5

/** A value hovering around the limit has to stay normal this long to count as recovered. Otherwise the team gets so many messages that they stop reading. */
export const RECOVER_AFTER_MS = 5 * 60_000

type WindowStats = { total: number; failures: number; p95: number }

export function alertValue(
  metric: Exclude<AlertMetric, 'newError'>,
  { total, failures, p95 }: WindowStats,
): number | null {
  switch (metric) {
    case 'p95':
      return total >= MIN_REQUESTS ? p95 : null
    case 'errorRate':
      return total >= MIN_REQUESTS || failures >= MIN_FAILURES ? (failures / total) * 100 : null
  }
}

type Limit = Pick<AlertCondition, 'metric' | 'threshold'>

/** New errors count from the limit up, other values have to go above it */
export const isBreached = ({ metric, threshold }: Limit, value: number) =>
  metric === 'newError' ? value >= threshold : value > threshold

/**
 * When a rule should alert. The preview page and the worker share this, so the count users see before creating a rule is what they will really get.
 * A period with an unknown value does not end an incident, because we cannot tell whether it recovered.
 *
 * @param points in time order
 * @param open an incident still open before the first point. It becomes the first in the result.
 */
export function incidentsOf(points: AlertPoint[], limit: Limit, open?: AlertIncident): AlertIncident[] {
  const incidents = open ? [{ ...open }] : []
  let calmSince: number | null = null
  for (const { ts, value } of points) {
    if (value === null) continue
    const last = incidents.at(-1)
    const active = last?.end === null ? last : null
    if (isBreached(limit, value)) {
      calmSince = null
      if (active) active.peak = Math.max(active.peak, value)
      else incidents.push({ start: ts, end: null, peak: value })
    } else if (active) {
      calmSince ??= ts
      if (ts - calmSince >= RECOVER_AFTER_MS) active.end = calmSince
    }
  }
  return incidents
}

export const ALERT_METRIC_LABELS: Record<AlertMetric, string> = {
  p95: 'p95',
  errorRate: 'Failure rate',
  newError: 'New errors',
}

const FORMATS: Record<AlertMetric, (value: number) => string> = {
  p95: ms,
  errorRate: (value) => `${value.toFixed(value > 0 && value < 10 ? 1 : 0)}%`,
  newError: (value) => count(value, 'error'),
}
export const formatAlertValue = (metric: AlertMetric, value: number) => FORMATS[metric](value)

/** Such as "p95 above 300 ms" */
export const describeLimit = ({ metric, threshold }: Limit) =>
  metric === 'newError'
    ? `${count(threshold, 'new error')} or more`
    : `${ALERT_METRIC_LABELS[metric]} above ${formatAlertValue(metric, threshold)}`

/** Such as "p95 above 300 ms over 15 minutes" */
export const describeCondition = (condition: Limit & Pick<AlertCondition, 'windowMinutes'>) =>
  `${describeLimit(condition)} over ${minutes(condition.windowMinutes)}`
