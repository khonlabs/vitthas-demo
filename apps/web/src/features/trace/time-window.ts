import type { Domain } from '~/lib/scale'

const MIN_SHARE = 0.02
/** A short request stays readable next to a job that ran much later. */
const MIN_WINDOW = 2

/** Keeps the window inside the request and never zooms in further than can be read. */
export function clampWindow([from, to]: Domain, total: number): Domain {
  const size = Math.min(total, Math.max(Math.min(total * MIN_SHARE, MIN_WINDOW), to - from))
  const start = Math.min(total - size, Math.max(0, from))
  return [start, start + size]
}

/** Zooms while the time at the anchor (0 to 1 of the window) stays in place. */
export function zoomWindow([from, to]: Domain, factor: number, total: number, anchor = 0.5): Domain {
  const at = from + (to - from) * anchor
  const size = (to - from) * factor
  return clampWindow([at - size * anchor, at + size * (1 - anchor)], total)
}

export function panWindow([from, to]: Domain, share: number, total: number): Domain {
  const shift = (to - from) * share
  return clampWindow([from + shift, to + shift], total)
}

/** A window that fits one step, with a small margin. */
export function windowOf(start: number, duration: number, total: number): Domain {
  const margin = duration * 0.06
  return clampWindow([start - margin, start + duration + margin], total)
}

export const isZoomed = ([from, to]: Domain, total: number) => to - from < total * 0.999
