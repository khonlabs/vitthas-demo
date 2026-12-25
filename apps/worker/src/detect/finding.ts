import type { ClickHouse } from '@vitthas/clickhouse'
import type { Deploy, Evidence, IssueKind, StackFrame } from '@vitthas/contracts'

/** ปัญหาที่ตัวตรวจจับพบ ยังไม่รู้ว่าผู้ใช้เคยจัดการไปแล้วหรือไม่ */
export type Finding = {
  /** ชนิด `error` มาจากการจัดกลุ่ม exception ไม่ได้มาจากตัวตรวจจับ */
  kind: Exclude<IssueKind, 'error'>
  /** เหมือนเดิมทุกรอบตราบใดที่เป็นปัญหาเดิม */
  fingerprint: string
  title: string
  service: string
  routeId: string
  evidence: Evidence[]
  suspect: Deploy | null
  firstSeen: number
  lastSeen: number
}

export type DetectContext = {
  clickhouse: ClickHouse
  projectId: string
  /** deploy ของโปรเจกต์จากใหม่ไปเก่า */
  deploys: Deploy[]
  /** deploy ที่เคยทำให้แย่ลง ต้องดูต่อว่ายังแย่อยู่ไหมแม้ผ่านไปหลายวัน */
  regressed: ReadonlySet<string>
  /** คำขอที่นานกว่านี้คือช้า ตามที่โปรเจกต์ตั้งไว้ */
  slowMs: number
}

/** ตัวตรวจจับอ่านเฉพาะข้อมูลในช่วงนี้ ตรวจซ้ำช่วงเดิมจึงได้ผลเดิม */
export type Window = { from: number; to: number }

export type Detector = (context: DetectContext, window: Window) => Promise<Finding[]>

/** พอให้เห็นว่าพังที่ไหนและใครเรียก */
const FRAMES = 5

/** ส่วนของ stack trace ที่ผู้ใช้แก้ได้ */
export const framesInApp = (stack: StackFrame[]) => stack.filter((frame) => frame.inApp).slice(0, FRAMES)

type WithoutId<T> = T extends { id: string } ? Omit<T, 'id'> : never

/** ให้รหัส E1, E2 ตามลำดับที่ควรอ่าน */
export const numbered = (evidence: WithoutId<Evidence>[]) =>
  evidence.map((item, index) => ({ id: `E${index + 1}`, ...item })) as Evidence[]
