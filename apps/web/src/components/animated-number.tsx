import { useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from '~/hooks/use-reduced-motion'
import { tween } from '~/lib/tween'

/** A number that runs from its old value to the new one when a filter changes. */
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
    // Start at the old value from the first frame, before the browser paints the new one
    show(0)
    return tween(500, show)
  }, [value, format, still])
  return (
    <span ref={ref} className="tabular-nums">
      {format(value)}
    </span>
  )
}
