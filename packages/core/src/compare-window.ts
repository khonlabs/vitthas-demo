const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** ใกล้ deploy พอที่เรื่องอื่นจะยังไม่เปลี่ยน */
export const COMPARE_MS = 2 * HOUR
/** route ที่คนเรียกน้อยต้องดูช่วงที่ยาวกว่านี้จึงจะมีคำขอพอ */
const MAX_COMPARE_MS = 24 * HOUR
/** process ที่เพิ่งเริ่มยังช้าเพราะ cache และ connection ว่างอยู่ ซึ่งหายเองและไม่ใช่ผลของโค้ดใหม่ */
const WARM_UP_MS = 2 * MINUTE

/** คำขอตั้งแต่ `from` ถึงก่อน deploy เทียบกับตั้งแต่ `start` ถึงก่อน `to` */
export type CompareWindow = { from: number; deployedAt: number; start: number; to: number }

/**
 * ช่วงที่ใช้เทียบจากแคบไปกว้าง ช่วงกว้างหยุดที่ deploy ข้างเคียงของบริการใดก็ได้ในโปรเจกต์
 * ไม่อย่างนั้นปัญหาจาก deploy อื่นจะถูกนับเป็นของ deploy นี้
 */
export function compareWindows(deployedAt: number, others: number[], now: number): CompareWindow[] {
  const previous = Math.max(deployedAt - MAX_COMPARE_MS, ...others.filter((ts) => ts < deployedAt))
  const next = Math.min(deployedAt + MAX_COMPARE_MS, ...others.filter((ts) => ts > deployedAt))
  const span = (from: number, to: number): CompareWindow => ({
    from,
    deployedAt,
    start: deployedAt + WARM_UP_MS,
    to: Math.min(to, now),
  })
  const near = span(deployedAt - COMPARE_MS, deployedAt + COMPARE_MS)
  const wide = span(Math.min(previous, near.from), Math.max(next, deployedAt + COMPARE_MS))
  return wide.from < near.from || wide.to > near.to ? [near, wide] : [near]
}
