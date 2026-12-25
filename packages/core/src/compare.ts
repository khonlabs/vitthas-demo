import type { LayerTimes, RouteCompare, RouteSide } from '@vitthas/contracts'
import { LAYERS } from '@vitthas/semantics'

/** ตัวเลขสรุปของคำขอชุดหนึ่ง พอให้บอกได้ว่าต่างจากอีกชุดจริงหรือแค่บังเอิญ */
export type Sample = {
  count: number
  failures: number
  /**
   * ตัวเลขเวลาทั้งหมดคิดจากคำขอที่สำเร็จ คำขอที่ล้มเหลวหรือถูกปฏิเสธมักจบเร็วหรือรอจนหมดเวลา
   * ถ้านับรวม ข้อผิดพลาดใหม่จะดูเหมือน route เร็วขึ้น
   */
  successes: number
  p95: number
  /** ค่าเฉลี่ยและความแปรปรวนของ ln(ระยะเวลา) latency หางยาว จึงเทียบกันเป็นเท่าแทนผลต่าง */
  logMean: number
  logVariance: number
  /** เวลาเฉลี่ยต่อคำขอ */
  layers: LayerTimes
}

export const EMPTY_SAMPLE: Sample = {
  count: 0,
  failures: 0,
  successes: 0,
  p95: 0,
  logMean: 0,
  logVariance: 0,
  layers: {},
}

/** น้อยกว่านี้ความแปรปรวนที่วัดได้ยังเชื่อไม่ได้ */
export const MIN_SAMPLES = 20

/** ความเชื่อมั่น 99.9% เพราะตรวจซ้ำทุกนาทีกับทุก route โอกาสผิดเพียงเล็กน้อยก็กลายเป็นการแจ้งผิดทุกวัน */
const LATENCY_Z = 3.29
/** ต้องแน่ใจว่าช้าลงเกิน 20% จึงควรค่าแก่การแจ้ง */
const MEANINGFUL_RATIO = Math.log(1.2)
/** ถ้ายังตัดความเป็นไปได้ที่จะต่างกันเกิน 50% ไม่ได้ แปลว่ายังไม่รู้ ไม่ใช่เท่าเดิม */
const UNNOTICED_RATIO = Math.log(1.5)
/** route ที่ตอบในไม่กี่มิลลิวินาที ช้าลงหลายเท่าก็ยังไม่มีใครรู้สึก */
const MEANINGFUL_MS = 10

/** ความเชื่อมั่น 99% */
const ERROR_Z = 2.58
/** ครั้งสองครั้งในคำขอแรก ๆ เกิดโดยบังเอิญได้ แม้คิดเป็นสัดส่วนแล้วจะดูสูง */
const MIN_FAILURES = 5
const MEANINGFUL_ERROR_RATE = 0.01
const UNNOTICED_ERROR_RATE = 0.1

export type LatencyChange = 'slower' | 'faster' | 'same' | 'unsure'
export type ErrorChange = 'more' | 'same' | 'unsure'

/** ช่วงความเชื่อมั่นแบบ Welch ของสัดส่วนเวลาหลังต่อก่อน ในหน่วย ln */
export function judgeLatency(before: Sample, after: Sample): LatencyChange {
  const [n1, n2] = [before.successes, after.successes]
  if (n1 < MIN_SAMPLES || n2 < MIN_SAMPLES) return 'unsure'
  const change = after.logMean - before.logMean
  const margin = LATENCY_Z * Math.sqrt(before.logVariance / n1 + after.logVariance / n2)
  const [low, high] = [change - margin, change + margin]
  if (low > MEANINGFUL_RATIO && after.p95 - before.p95 >= MEANINGFUL_MS) return 'slower'
  if (high < -MEANINGFUL_RATIO && before.p95 - after.p95 >= MEANINGFUL_MS) return 'faster'
  return Math.max(Math.abs(low), Math.abs(high)) < UNNOTICED_RATIO ? 'same' : 'unsure'
}

/** ช่วงความเชื่อมั่นแบบ Wilson ใช้ได้แม้ล้มเหลว 0 ครั้งหรือคำขอน้อย */
function wilson({ count, failures }: Sample) {
  const rate = failures / count
  const z2 = ERROR_Z ** 2 / count
  const center = rate + z2 / 2
  const spread = ERROR_Z * Math.sqrt((rate * (1 - rate)) / count + z2 / (4 * count))
  return { rate, low: (center - spread) / (1 + z2), high: (center + spread) / (1 + z2) }
}

/** ช่วงความเชื่อมั่นแบบ Newcombe ของผลต่างอัตราล้มเหลว */
export function judgeErrors(before: Sample, after: Sample): ErrorChange {
  if (before.count === 0 || after.count === 0) return 'unsure'
  const [a, b] = [wilson(before), wilson(after)]
  const change = b.rate - a.rate
  const low = change - Math.hypot(b.rate - b.low, a.high - a.rate)
  const high = change + Math.hypot(b.high - b.rate, a.rate - a.low)
  if (low > MEANINGFUL_ERROR_RATE && after.failures >= MIN_FAILURES) return 'more'
  return high < UNNOTICED_ERROR_RATE ? 'same' : 'unsure'
}

/**
 * โอกาสสูงสุดที่จะเห็น `seen` จาก `total` ครั้งโดยบังเอิญ เมื่อปกติเกิดในสัดส่วน `usual` ซึ่งน้อยกว่าที่เห็น
 * เป็นขอบบนของ Chernoff ใช้ได้ทั้งตอนมีคำขอไม่กี่ครั้งและหลายแสนครั้ง
 */
export function chanceOf(seen: number, total: number, usual: number) {
  const rate = seen / total
  const weigh = (a: number, b: number) => (a === 0 ? 0 : a * Math.log(a / b))
  return Math.exp(-total * (weigh(rate, usual) + weigh(1 - rate, 1 - usual)))
}

function verdictOf(errors: ErrorChange, latency: LatencyChange): RouteCompare['verdict'] {
  if (errors === 'more') return 'errors'
  if (latency === 'slower' || latency === 'faster') return latency
  return errors === 'unsure' || latency === 'unsure' ? 'unsure' : 'same'
}

/** ชั้นที่เวลาเฉลี่ยเปลี่ยนมากที่สุด */
function topLayerOf(before: LayerTimes, after: LayerTimes) {
  const deltas = LAYERS.map((layer) => ({ layer, delta: (after[layer] ?? 0) - (before[layer] ?? 0) }))
  return deltas.reduce((top, next) => (Math.abs(next.delta) > Math.abs(top.delta) ? next : top))
}

const toSide = ({ count, failures, p95, layers }: Sample): RouteSide => ({
  count,
  p95,
  errorRate: count > 0 ? failures / count : 0,
  layers,
})

export type Comparison = Pick<RouteCompare, 'before' | 'after' | 'verdict' | 'topLayer' | 'topLayerDelta'> & {
  latency: LatencyChange
  errors: ErrorChange
}

export function compareSamples(before: Sample, after: Sample): Comparison {
  const latency = judgeLatency(before, after)
  const errors = judgeErrors(before, after)
  const { layer, delta } = topLayerOf(before.layers, after.layers)
  return {
    before: toSide(before),
    after: toSide(after),
    verdict: verdictOf(errors, latency),
    topLayer: layer,
    topLayerDelta: delta,
    latency,
    errors,
  }
}
