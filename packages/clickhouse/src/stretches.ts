import {
  type AbruptChange,
  abruptChanges,
  compareSamples,
  type CompareWindow,
  type Comparison,
  EMPTY_SAMPLE,
  MEANINGFUL_ERROR_RATE,
  MEANINGFUL_RATIO,
  MIN_SAMPLES,
} from '@vitthas/core'
import type { ClickHouse } from './client'
import {
  compareSides,
  type DeployTarget,
  entriesThrough,
  LOG_DURATION,
  type RouteImpact,
  type Side,
  type Sides,
  sidesOf,
  SUCCEEDED,
} from './compare-sides'
import { count, epochMs, rawAs } from './expressions'

/** Enough to see a change within seconds in a short period, without reading every request of a busy route */
const SLICES = 500

/** Requests of each route in short slices of a period, oldest first */
async function slicesOf(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget,
  side: Side,
  routes: string[],
) {
  const sliceMs = Math.ceil((side.to - side.from) / SLICES)
  const rows = await entriesThrough(clickhouse, projectId, deploy, side)
    .where('route_id', 'in', routes)
    .select([
      'route_id',
      rawAs<number, 'slice'>(`intDiv(toUnixTimestamp64Milli(start_time), ${sliceMs})`, 'slice'),
      epochMs('min(start_time)', 'at'),
      count('total'),
      count('failures', 'failed'),
      count('successes', SUCCEEDED),
      rawAs<number, 'log_sum'>(`sumIf(${LOG_DURATION}, ${SUCCEEDED})`, 'log_sum'),
      rawAs<number, 'log_squares'>(`sumIf(pow(${LOG_DURATION}, 2), ${SUCCEEDED})`, 'log_squares'),
    ])
    .groupBy(['route_id', 'slice'])
    .orderBy('slice')
    .execute()
  return Map.groupBy(rows, (row) => row.route_id)
}
type RouteSlice = NonNullable<ReturnType<Awaited<ReturnType<typeof slicesOf>>['get']>>[number]

/** When the route changed in the way it got worse after the deploy, oldest first */
function changesIn(slices: RouteSlice[], { latency, errors }: Comparison): AbruptChange[] {
  const speeds = slices
    .filter(({ successes }) => successes > 0)
    .map(({ at, successes: count, log_sum: sum, log_squares: squares }) => ({ at, count, sum, squares }))
  const failures = slices.map(({ at, total: count, failures: sum }) => ({ at, count, sum, squares: sum }))
  return [
    ...(latency === 'slower' ? abruptChanges(speeds, MEANINGFUL_RATIO) : []),
    ...(errors === 'more' ? abruptChanges(failures, MEANINGFUL_ERROR_RATE) : []),
  ].sort((a, b) => a.at - b.at)
}

/** Since when the route was the way it was right before the deploy. Null when it did not change. */
function settledSince(slices: RouteSlice[], impact: RouteImpact) {
  const requestsSince = (from: number) =>
    slices.reduce((sum, { at, total }) => sum + (at >= from ? total : 0), 0)
  // A handful of requests right before the deploy cannot show how the route was
  return changesIn(slices, impact).findLast(({ at }) => requestsSince(at) >= MIN_SAMPLES)?.at ?? null
}

/** When the route got worse although the new version had been running well, and until when it stayed that way */
function laterProblem(slices: RouteSlice[], impact: RouteImpact, { start, to }: CompareWindow) {
  const changes = changesIn(slices, impact).filter(({ at }) => at > start)
  const index = changes.findIndex(({ before, after }) => after > before)
  const change = changes[index]
  return change ? { from: change.at, to: changes[index + 1]?.at ?? to } : null
}

/**
 * Compares routes that got worse again, but only the time right before the deploy with the time right after it.
 *
 * A deploy is responsible for what changes at that moment. When a route got worse at another moment, something else
 * happened, such as an outage of an external service. Both sides therefore end where the route suddenly changed.
 */
export async function compareStretches(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget,
  window: CompareWindow,
  worse: RouteImpact[],
): Promise<RouteImpact[]> {
  const { before, after } = sidesOf(deploy, window)
  // Requests during the warm-up can show that the new version was fine, but only when they say which version they ran on
  const proof: Side = {
    from: window.deployedAt,
    to: window.to,
    version: { is: 'in', values: [deploy.version] },
  }
  const routes = worse.map(({ routeId }) => routeId)
  const [slicesBefore, slicesAfter] = await Promise.all(
    [before, proof].map((side) => slicesOf(clickhouse, projectId, deploy, side, routes)),
  )
  const compareAgain = async (impact: RouteImpact, sides: Sides): Promise<RouteImpact> => {
    const route = { is: 'in' as const, values: [impact.routeId] }
    const [compared] = await compareSides(clickhouse, projectId, deploy, sides, route)
    // Every request until the later problem may have come during the warm-up
    return compared ?? { ...impact, ...compareSamples(impact.baseline, EMPTY_SAMPLE), sides }
  }
  return Promise.all(
    worse.map(async (impact) => {
      const since = settledSince(slicesBefore!.get(impact.routeId) ?? [], impact)
      const problem = laterProblem(slicesAfter!.get(impact.routeId) ?? [], impact, window)
      if (since === null && !problem) return impact
      const settled = { ...before, from: since ?? before.from }
      if (!problem) return compareAgain(impact, { before: settled, after })

      const fine = { ...after, to: problem.from }
      const [compared, later] = await Promise.all([
        compareAgain(impact, { before: settled, after: fine }),
        compareAgain(impact, { before: fine, after: { ...after, ...problem } }),
      ])
      return { ...compared, later }
    }),
  )
}
