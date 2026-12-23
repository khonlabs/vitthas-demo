import { useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from '~/hooks/use-reduced-motion'
import { tween } from '~/lib/tween'

/** ตัวเลขที่วิ่งจากค่าเดิมไปค่าใหม่เมื่อเปลี่ยนตัวกรอง */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)
  const still = useReducedMotion()
  useLayoutEffect(() => {
    const from = shown.current
    if (from === value) return
    const show = (k: number) => {
      shown.current = from + (value - from) * k
      if (ref.current) ref.current.textContent = format(shown.current)
    }
    if (still) return show(1)
    // เริ่มจากค่าเดิมตั้งแต่เฟรมแรก ก่อนที่เบราว์เซอร์จะวาดค่าใหม่
    show(0)
    return tween(500, show)
  }, [value, format, still])
  return (
    <span ref={ref} className="tabular-nums">
      {format(value)}
    </span>
  )
}
