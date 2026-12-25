import { describe, expect, test } from 'bun:test'
import { compareSamples, EMPTY_SAMPLE, type Sample } from './compare'
import { compareWindows } from './compare-window'

/** latency แบบ log-normal รอบค่ากลาง `ms` */
const sample = (count: number, ms: number, { failures = 0, sigma = 0.35 } = {}): Sample => ({
  count,
  failures,
  successes: count - failures,
  p95: ms * Math.exp(1.645 * sigma),
  logMean: Math.log(ms),
  logVariance: sigma ** 2,
  layers: { handler: 5, db: ms - 5 },
})
const verdict = (before: Sample, after: Sample) => compareSamples(before, after).verdict

describe('ตัดสินว่า route เปลี่ยนไปจริงหรือไม่', () => {
  test('ช้าลงหรือเร็วขึ้นชัดเจน บอกได้ตั้งแต่คำขอยังไม่มาก', () => {
    expect(verdict(sample(25, 40), sample(25, 120))).toBe('slower')
    expect(verdict(sample(25, 120), sample(25, 40))).toBe('faster')
  })

  test('คำขอน้อยเกินไปบอกว่ายังไม่รู้ ไม่บอกว่าเท่าเดิม', () => {
    expect(verdict(sample(8, 40), sample(8, 400))).toBe('unsure')
    expect(verdict(EMPTY_SAMPLE, sample(500, 40))).toBe('unsure')
    expect(verdict(sample(25, 40, { sigma: 0.8 }), sample(25, 55, { sigma: 0.8 }))).toBe('unsure')
  })

  test('ต่างกันเล็กน้อยไม่ถือว่าเปลี่ยน แม้คำขอมากจนวัดความต่างได้', () => {
    expect(verdict(sample(50_000, 100), sample(50_000, 108))).toBe('same')
    expect(verdict(sample(5_000, 1), sample(5_000, 3))).not.toBe('slower')
  })

  test('ล้มเหลวบ่อยขึ้นสำคัญกว่าเวลาที่เปลี่ยน', () => {
    expect(verdict(sample(200, 40), sample(200, 120, { failures: 30 }))).toBe('errors')
  })

  test('ล้มเหลวครั้งเดียวในคำขอแรก ๆ ยังไม่ใช่ปัญหา', () => {
    expect(verdict(sample(400, 40, { failures: 4 }), sample(3, 40, { failures: 1 }))).toBe('unsure')
    expect(verdict(sample(400, 40, { failures: 4 }), sample(400, 40, { failures: 7 }))).toBe('same')
  })

  test('บอกชั้นที่เวลาเปลี่ยนมากที่สุดพร้อมผลต่าง', () => {
    expect(compareSamples(sample(100, 40), sample(100, 120))).toMatchObject({
      topLayer: 'db',
      topLayerDelta: 80,
    })
  })
})

describe('ช่วงเวลาที่ใช้เทียบ', () => {
  const HOUR = 3_600_000
  const deployedAt = 1_000 * HOUR

  test('ช่วงกว้างหยุดที่ deploy ข้างเคียง ปัญหาของ deploy อื่นจึงไม่ปนเข้ามา', () => {
    const [near, wide] = compareWindows(deployedAt, [deployedAt - 5 * HOUR, deployedAt + 9 * HOUR], Infinity)
    expect([near?.from, near?.to]).toEqual([deployedAt - 2 * HOUR, deployedAt + 2 * HOUR])
    expect([wide?.from, wide?.to]).toEqual([deployedAt - 5 * HOUR, deployedAt + 9 * HOUR])
  })

  test('ไม่มีช่วงกว้างเมื่อขยายไม่ได้ และไม่อ่านเลยเวลาปัจจุบัน', () => {
    const now = deployedAt + HOUR
    expect(compareWindows(deployedAt, [deployedAt - HOUR], now)).toEqual([
      expect.objectContaining({ from: deployedAt - 2 * HOUR, to: now }),
    ])
  })
})
