import type { ReactNode } from 'react'

type TipProps = { x: number; y: number; width: number; children: ReactNode }

/** A box next to the pointer that flips sides near the right edge. */
export function Tip({ x, y, width, children }: TipProps) {
  const flip = x > width - 260 && x > width / 2
  return (
    <div
      className="pointer-events-none absolute z-20 rounded-lg bg-popover px-3 py-2 text-[13px] leading-snug whitespace-nowrap text-popover-foreground tabular-nums shadow-lg ring-1 ring-foreground/10"
      style={{ top: Math.max(0, y - 12), ...(flip ? { right: width - x + 14 } : { left: x + 14 }) }}
    >
      {children}
    </div>
  )
}
