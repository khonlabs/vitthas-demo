/** A larger gap means the system clock was adjusted, or the machine just woke from sleep */
const MAX_DRIFT_MS = 2

let offset = Number.NEGATIVE_INFINITY

/**
 * epoch ms finer than 1 ms. `Date.now()` drops the fraction, so shorter steps would start at the same time and appear in the wrong order.
 * `Date.now()` is always behind the real time, so the largest difference seen is the closest to the truth.
 */
export function now() {
  const wall = Date.now()
  const elapsed = performance.now()
  offset = Math.max(offset, wall - elapsed)
  if (offset + elapsed - wall > MAX_DRIFT_MS) offset = wall - elapsed
  return offset + elapsed
}
