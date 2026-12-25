import { MIN } from './duration'
import { viewerClock } from './time-zone'

export type Domain = readonly [from: number, to: number]

/** Latency spans several orders of magnitude, so a log axis shows normal and very slow requests together. */
export const LATENCY_DOMAIN: Domain = [3, 5000]
export const LATENCY_TICKS = [10, 100, 1000]

export function linear([from, to]: Domain, start: number, end: number) {
  const k = (end - start) / (to - from)
  return { at: (v: number) => start + (v - from) * k, invert: (p: number) => from + (p - start) / k }
}

export function log([from, to]: Domain, start: number, end: number) {
  const inner = linear([Math.log(from), Math.log(to)], start, end)
  return {
    at: (v: number) => inner.at(Math.log(Math.min(to, Math.max(from, v)))),
    invert: (p: number) => Math.exp(inner.invert(p)),
  }
}

/** The top of the axis, rounded to a readable number. */
export function niceMax(v: number) {
  if (v <= 0) return 1
  const base = 10 ** Math.floor(Math.log10(v))
  return [1, 1.5, 2, 3, 4, 5, 8, 10].map((m) => m * base).find((m) => m >= v)!
}

const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360].map((m) => m * MIN)

/** Round clock times for the viewer, far enough apart that labels don't collide. */
export function timeTicks([from, to]: Domain, width: number, minGap = 72) {
  const step = STEPS.find((s) => (s / (to - from)) * width >= minGap) ?? STEPS.at(-1)!
  const [hours, minutes] = viewerClock().time(from).split(':').map(Number)
  const sinceMidnight = (hours * 60 + minutes) * MIN + (from % MIN)
  const first = from + ((step - (sinceMidnight % step)) % step)
  const ticks: number[] = []
  for (let t = first; t <= to; t += step) ticks.push(t)
  return ticks
}

/** A bar with only its top end rounded. */
export function barPath(x: number, y: number, w: number, h: number, r = 2.5) {
  const q = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + q}Q${x},${y} ${x + q},${y}H${x + w - q}Q${x + w},${y} ${x + w},${y + q}V${y + h}Z`
}

/** A line that breaks where data is missing. A lone point still shows as a dot when line caps are round. */
export function linePath(points: ([x: number, y: number] | null)[]) {
  let drawing = false
  return points
    .map((p) => {
      if (!p) {
        drawing = false
        return ''
      }
      const at = `${p[0].toFixed(1)},${p[1].toFixed(1)}`
      const s = drawing ? `L${at}` : `M${at}L${at}`
      drawing = true
      return s
    })
    .join('')
}

/** The step between ticks on a linear axis, ending in 1, 2 or 5. */
export function niceStep(rough: number) {
  const base = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 5, 10].map((m) => m * base).find((s) => s >= rough)!
}
