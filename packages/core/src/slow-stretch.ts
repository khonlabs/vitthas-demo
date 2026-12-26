import { chanceOf, MIN_SAMPLES } from './compare'

/** Requests of one route in a short period, and how many of them were slow */
export type SlowCount = {
  total: number
  slow: number
  /** When the first and last slow request arrived. Only means something when `slow` is above 0. */
  firstSlow: number
  lastSlow: number
}
export type SlowStretch = { from: number; to: number; total: number; slow: number }

const MINUTE = 60_000

/** Being slow once or twice can happen at any time */
const MIN_SLOW = 3
/** Anything shorter is over before someone can look at it */
const MIN_LASTING_MS = 2 * MINUTE
/** What to expect of a route when there are too few other requests to measure it */
const USUAL_SLOW = 0.1
/** Every route is checked all the time, so chance has to be very unlikely or false alarms become routine */
const MAX_CHANCE = 1e-4

const countOf = (periods: SlowCount[]) => ({
  total: periods.reduce((sum, { total }) => sum + total, 0),
  slow: periods.reduce((sum, { slow }) => sum + slow, 0),
})

/** The run of periods in which slow requests outnumber the others the most, so at least half of its requests are slow */
function slowestRun(periods: SlowCount[]) {
  let best = { score: 0, start: 0, end: 0 }
  let current = { score: 0, start: 0 }
  for (const [index, { total, slow }] of periods.entries()) {
    if (current.score <= 0) current = { score: 0, start: index }
    current.score += slow - (total - slow)
    if (current.score > best.score) best = { ...current, end: index + 1 }
  }
  return best
}

/**
 * The stretches of time in which a route was mostly slow, oldest first. They start and end where the slowness does,
 * so an outage that has just begun counts from its first slow request.
 */
export function slowStretches(periods: SlowCount[]): SlowStretch[] {
  const { score, start, end } = slowestRun(periods)
  if (score === 0) return []
  const [earlier, run, later] = [periods.slice(0, start), periods.slice(start, end), periods.slice(end)]
  const { total, slow } = countOf(run)
  const others = countOf([...earlier, ...later])
  const usual = others.total < MIN_SAMPLES ? USUAL_SLOW : (others.slow + 1) / (others.total + 1)
  const [from, to] = [run[0]!.firstSlow, run.at(-1)!.lastSlow]
  // This run was picked because it is the slowest. It could have started at any request.
  const chance = slow / total > usual ? chanceOf(slow, total, usual) * (total + others.total) : 1
  if (slow < MIN_SLOW || to - from < MIN_LASTING_MS || chance >= MAX_CHANCE) return []
  return [...slowStretches(earlier), { from, to, total, slow }, ...slowStretches(later)]
}
