/** เวลาที่ต่างกันเกินนี้แปลว่านาฬิกาของเครื่องถูกปรับ หรือเครื่องเพิ่งตื่นจากโหมดพัก */
const MAX_DRIFT_MS = 2

let offset = Number.NEGATIVE_INFINITY

/**
 * epoch ms ที่ละเอียดกว่า 1 ms `Date.now()` ปัดเศษทิ้ง ขั้นตอนที่สั้นกว่านั้นจึงได้เวลาเริ่มเท่ากันและเรียงผิดลำดับ
 * `Date.now()` ช้ากว่าเวลาจริงเสมอ ค่าต่างที่มากที่สุดที่เคยเห็นจึงใกล้ความจริงที่สุด
 */
export function now() {
  const wall = Date.now()
  const elapsed = performance.now()
  offset = Math.max(offset, wall - elapsed)
  if (offset + elapsed - wall > MAX_DRIFT_MS) offset = wall - elapsed
  return offset + elapsed
}
