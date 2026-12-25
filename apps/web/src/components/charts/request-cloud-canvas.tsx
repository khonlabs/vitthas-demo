import type { Points } from '@vitthas/contracts'
import { useLayoutEffect, useRef } from 'react'
import { useIsDark } from '~/hooks/use-is-dark'

/** One dot drawn ahead of time and stamped again and again, fast enough for ten thousand dots per frame. */
function stamp(color: string, radius: number, alpha: number, dpr: number) {
  const size = Math.ceil((radius + 1) * 2 * dpr)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.arc(size / 2, size / 2, radius * dpr, 0, 2 * Math.PI)
  ctx.fill()
  return { canvas, half: size / 2 }
}

type Props = {
  points: Points
  x: (ts: number) => number
  y: (ms: number) => number
  width: number
  height: number
  /** Highlights this route and fades the other dots. */
  focusRoute?: string
}

export function RequestCloudCanvas({ points, x, y, width, height, focusRoute }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dark = useIsDark()

  useLayoutEffect(() => {
    const canvas = ref.current!
    const dpr = window.devicePixelRatio || 1
    canvas.width = width * dpr
    canvas.height = height * dpr
    const ctx = canvas.getContext('2d')!
    const css = getComputedStyle(canvas)
    const color = (name: string) => css.getPropertyValue(name)
    const focus = focusRoute ? points.routes.indexOf(focusRoute) : -1
    const dimmed = focus >= 0

    const normal = stamp(color('--dot'), 1.6, dimmed ? 0.55 : 0.75, dpr)
    const focused = stamp(color('--primary'), 2.1, 0.75, dpr)
    const failed = stamp(color('--critical'), 2.6, 0.95, dpr)
    const failedDim = stamp(color('--critical'), 2.2, 0.6, dpr)

    // Important dots go last so nothing covers them
    const later: [number, ReturnType<typeof stamp>][] = []
    const put = (i: number, { canvas: dot, half }: ReturnType<typeof stamp>) =>
      ctx.drawImage(dot, x(points.ts[i]) * dpr - half, y(points.duration[i]) * dpr - half)
    for (let i = 0; i < points.ts.length; i++) {
      const own = points.route[i] === focus
      if (points.failed[i]) later.push([i, dimmed && !own ? failedDim : failed])
      else if (own) later.push([i, focused])
      else put(i, normal)
    }
    for (const [i, dot] of later) put(i, dot)
  }, [points, x, y, width, height, focusRoute, dark])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-0 animate-in duration-200 fade-in"
      style={{ width, height }}
    />
  )
}
