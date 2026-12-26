const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Close enough to the deploy that nothing else has changed */
export const COMPARE_MS = 2 * HOUR
/** Routes with little traffic need a longer period than this to have enough requests */
const MAX_COMPARE_MS = 24 * HOUR
/** A process that just started is slow because its caches and connections are empty. That passes and is not caused by the new code. */
export const WARM_UP_MS = 2 * MINUTE

/** Requests from `from` until the deploy, compared with `start` until `to` */
export type CompareWindow = { from: number; deployedAt: number; start: number; to: number }

/**
 * The periods to compare, from narrow to wide. A wide period stops at the neighboring deploy of any service in the project,
 * otherwise an issue from another deploy would count as this one's.
 */
export function compareWindows(deployedAt: number, others: number[], now: number): CompareWindow[] {
  const previous = Math.max(deployedAt - MAX_COMPARE_MS, ...others.filter((ts) => ts < deployedAt))
  const next = Math.min(deployedAt + MAX_COMPARE_MS, ...others.filter((ts) => ts > deployedAt))
  const span = (from: number, to: number): CompareWindow => ({
    from,
    deployedAt,
    start: deployedAt + WARM_UP_MS,
    to: Math.min(to, now),
  })
  const near = span(deployedAt - COMPARE_MS, deployedAt + COMPARE_MS)
  const wide = span(Math.min(previous, near.from), Math.max(next, deployedAt + COMPARE_MS))
  return wide.from < near.from || wide.to > near.to ? [near, wide] : [near]
}
