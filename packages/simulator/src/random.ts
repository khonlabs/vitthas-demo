export type Rng = () => number

/** ตัวสุ่มแบบกำหนด seed ได้ ข้อมูลจึงเหมือนเดิมทุกครั้งทั้งฝั่ง server และ browser */
export function rngFrom(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const hex = (r: Rng, n: number) =>
  Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('')

export const intBetween = (r: Rng, from: number, to: number) => from + Math.floor(r() * (to - from))

/** ค่าแบบ log-normal รอบมัธยฐาน ให้หางยาวเหมือน latency จริง */
export function around(r: Rng, median: number, sigma = 0.35) {
  const z = Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r())
  return median * Math.exp(sigma * z)
}
