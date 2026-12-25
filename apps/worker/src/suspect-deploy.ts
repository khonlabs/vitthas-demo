import type { Deploy } from '@vitthas/contracts'

const DAY = 24 * 60 * 60_000

type Appearance = {
  at: number
  /** ว่างเมื่อแอปไม่ได้ส่ง `service.version` มา */
  version: string
  /** ระบบเริ่มสังเกตว่ายังไม่มีข้อผิดพลาดนี้ตั้งแต่เมื่อไร */
  absentSince: number
}

/**
 * deploy ที่น่าจะทำให้ข้อผิดพลาดนี้เกิดขึ้น `deploys` เป็นของบริการและ environment เดียวกัน เรียงจากใหม่ไปเก่า
 *
 * ข้อผิดพลาดที่นาน ๆ เกิดทีอาจมีอยู่ก่อนแล้วแต่ยังไม่ทันได้เห็น
 * จึงโทษ deploy เฉพาะเมื่อช่วงที่สังเกตว่าไม่มีก่อน deploy นานกว่าช่วงที่รอจนเกิดหลัง deploy
 */
export function suspectDeployOf({ at, version, absentSince }: Appearance, deploys: Deploy[]): Deploy | null {
  const deploy = deploys.find((candidate) => (version ? candidate.version === version : candidate.ts <= at))
  if (!deploy) return null
  // CI อาจแจ้งหลังเวอร์ชันใหม่เริ่มรับคำขอแล้ว
  const waited = Math.max(0, at - deploy.ts)
  const absent = deploy.ts - absentSince
  return waited <= DAY && absent > waited ? deploy : null
}
