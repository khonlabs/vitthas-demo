const easeOutQuart = (t: number) => 1 - (1 - t) ** 4

/** Calls onFrame with values from 0 to 1 over the duration. Returns a function that stops it. */
export function tween(durationMs: number, onFrame: (progress: number) => void) {
  const start = performance.now()
  let frame = requestAnimationFrame(function step(now) {
    const t = Math.min(1, Math.max(0, now - start) / durationMs)
    onFrame(easeOutQuart(t))
    if (t < 1) frame = requestAnimationFrame(step)
  })
  return () => cancelAnimationFrame(frame)
}
