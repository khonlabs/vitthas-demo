import { animate, useReducedMotion } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'

/** ตัวเลขที่วิ่งจากค่าเดิมไปค่าใหม่เมื่อเปลี่ยนตัวกรอง */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)
  const still = useReducedMotion()
  useLayoutEffect(() => {
    if (shown.current === value) return
    // เริ่มจากค่าเดิมตั้งแต่เฟรมแรก ก่อนที่เบราว์เซอร์จะวาดค่าใหม่
    if (ref.current) ref.current.textContent = format(shown.current)
    const controls = animate(shown.current, value, {
      duration: still ? 0 : 0.5,
      ease: [0.25, 1, 0.5, 1],
      onUpdate: (n) => {
        shown.current = n
        if (ref.current) ref.current.textContent = format(n)
      },
    })
    return () => controls.stop()
  }, [value, format, still])
  return (
    <span ref={ref} className="tabular-nums">
      {format(value)}
    </span>
  )
}
