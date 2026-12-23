const easeOutQuart = (t: number) => 1 - (1 - t) ** 4

/** เรียก onFrame ด้วยค่าจาก 0 ถึง 1 จนครบเวลา คืนฟังก์ชันสำหรับหยุด */
export function tween(durationMs: number, onFrame: (progress: number) => void) {
  const start = performance.now()
  let frame = requestAnimationFrame(function step(now) {
    const t = Math.min(1, Math.max(0, now - start) / durationMs)
    onFrame(easeOutQuart(t))
    if (t < 1) frame = requestAnimationFrame(step)
  })
  return () => cancelAnimationFrame(frame)
}
