import { HOUR, MIN } from './duration'

export type Domain = readonly [from: number, to: number]

/** latency กระจายหลายเท่าตัว แกนแบบ log จึงเห็นทั้งคำขอปกติและคำขอที่ช้ามากพร้อมกัน */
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

/** ค่าสูงสุดของแกนที่ปัดเป็นเลขอ่านง่าย */
export function niceMax(v: number) {
  if (v <= 0) return 1
  const base = 10 ** Math.floor(Math.log10(v))
  return [1, 1.5, 2, 3, 4, 5, 8, 10].map((m) => m * base).find((m) => m >= v)!
}

const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360].map((m) => m * MIN)
const BANGKOK = 7 * HOUR

/** เวลาบนแกนที่ลงตัวตามนาฬิกาไทย ห่างกันพอให้ป้ายไม่ชน */
export function timeTicks([from, to]: Domain, width: number, minGap = 72) {
  const step = STEPS.find((s) => (s / (to - from)) * width >= minGap) ?? STEPS.at(-1)!
  const first = Math.ceil((from + BANGKOK) / step) * step - BANGKOK
  const ticks: number[] = []
  for (let t = first; t <= to; t += step) ticks.push(t)
  return ticks
}

/** แท่งที่มนเฉพาะปลายบน */
export function barPath(x: number, y: number, w: number, h: number, r = 2.5) {
  const q = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + q}Q${x},${y} ${x + q},${y}H${x + w - q}Q${x + w},${y} ${x + w},${y + q}V${y + h}Z`
}

/** เส้นที่ขาดตรงช่วงที่ไม่มีข้อมูล จุดที่อยู่ลำพังยังเห็นเป็นจุดเมื่อปลายเส้นมน */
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

/** ระยะห่างของขีดบนแกนเชิงเส้นที่ลงท้ายด้วย 1, 2 หรือ 5 */
export function niceStep(rough: number) {
  const base = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 5, 10].map((m) => m * base).find((s) => s >= rough)!
}
