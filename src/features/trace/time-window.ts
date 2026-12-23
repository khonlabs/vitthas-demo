import type { Domain } from '~/components/charts/scale'

const MIN_SHARE = 0.02

/** เลื่อนหน้าต่างให้อยู่ในช่วงของคำขอเสมอ และไม่ซูมลึกเกินกว่าที่อ่านได้ */
export function clampWindow([from, to]: Domain, total: number): Domain {
  const size = Math.min(total, Math.max(total * MIN_SHARE, to - from))
  const start = Math.min(total - size, Math.max(0, from))
  return [start, start + size]
}

/** ซูมโดยให้เวลาตรง anchor (0 ถึง 1 ของหน้าต่าง) อยู่ที่เดิม */
export function zoomWindow([from, to]: Domain, factor: number, total: number, anchor = 0.5): Domain {
  const at = from + (to - from) * anchor
  const size = (to - from) * factor
  return clampWindow([at - size * anchor, at + size * (1 - anchor)], total)
}

export function panWindow([from, to]: Domain, share: number, total: number): Domain {
  const shift = (to - from) * share
  return clampWindow([from + shift, to + shift], total)
}

/** หน้าต่างที่พอดีกับขั้นตอนหนึ่ง เว้นขอบเล็กน้อย */
export function windowOf(start: number, duration: number, total: number): Domain {
  const margin = duration * 0.06
  return clampWindow([start - margin, start + duration + margin], total)
}

export const isZoomed = ([from, to]: Domain, total: number) => to - from < total * 0.999
