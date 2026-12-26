/** One value per request, added up so that sets of requests can be joined and split again */
type Total = { count: number; sum: number; squares: number }

/** Requests that arrived in a short period */
export type Slice = Total & {
  /** When the first of them arrived */
  at: number
}

/** A moment when a route became different, with the average before and after it */
export type AbruptChange = { at: number; before: number; after: number }

/** Fewer than this can be the odd slow request at either end */
const MIN_REQUESTS = 5
/** The square of 3.29, for 99.9% confidence. Every moment is tried, so one of them often looks special by chance. */
const CERTAIN = 10.8

const NOTHING: Total = { count: 0, sum: 0, squares: 0 }
const add = (a: Total, b: Total): Total => ({
  count: a.count + b.count,
  sum: a.sum + b.sum,
  squares: a.squares + b.squares,
})
const subtract = (a: Total, b: Total): Total => ({
  count: a.count - b.count,
  sum: a.sum - b.sum,
  squares: a.squares - b.squares,
})
const meanOf = ({ count, sum }: Total) => sum / count
/** Sum of the squared distances to the average */
const spreadOf = ({ count, sum, squares }: Total) => Math.max(0, squares - sum ** 2 / count)

type Split = {
  index: number
  before: Total
  after: Total
  /** How much smaller the spread is with an average on each side than with one for everything */
  explained: number
}

function bestSplit(slices: Slice[], whole: Total) {
  let best: Split | null = null
  let before = NOTHING
  for (const [index, slice] of slices.entries()) {
    const after = subtract(whole, before)
    if (Math.min(before.count, after.count) >= MIN_REQUESTS) {
      const explained = ((before.count * after.count) / whole.count) * (meanOf(after) - meanOf(before)) ** 2
      if (!best || explained > best.explained) best = { index, before, after, explained }
    }
    before = add(before, slice)
  }
  return best
}

/** The same measure for a straight line over time instead of a split */
function explainedByLine(slices: Slice[], whole: Total) {
  const middle = slices.reduce((sum, { at, count }) => sum + at * count, 0) / whole.count
  const together = slices.reduce(
    (sum, slice) => sum + (slice.at - middle) * (slice.sum - slice.count * meanOf(whole)),
    0,
  )
  const alone = slices.reduce((sum, { at, count }) => sum + count * (at - middle) ** 2, 0)
  return alone > 0 ? together ** 2 / alone : 0
}

/**
 * The moments when a route suddenly became different, oldest first. Between them it stayed about the same.
 * `meaningful` is the smallest difference between averages that matters.
 *
 * Something that grows little by little, such as a memory leak, has no such moment. It began where the slices begin.
 */
export function abruptChanges(slices: Slice[], meaningful: number): AbruptChange[] {
  const whole = slices.reduce(add, NOTHING)
  const split = bestSplit(slices, whole)
  if (!split) return []
  const [before, after] = [meanOf(split.before), meanOf(split.after)]
  const noise = (spreadOf(split.before) + spreadOf(split.after)) / (whole.count - 2)
  const isCertain = split.explained > CERTAIN * noise
  const isGradual = explainedByLine(slices, whole) - split.explained > CERTAIN * noise
  if (Math.abs(after - before) <= meaningful || !isCertain || isGradual) return []
  return [
    ...abruptChanges(slices.slice(0, split.index), meaningful),
    { at: slices[split.index]!.at, before, after },
    ...abruptChanges(slices.slice(split.index), meaningful),
  ]
}
