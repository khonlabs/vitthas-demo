import { createHash } from 'node:crypto'
import type { Grouping, StackFrame } from '@vitthas/contracts'
import { normalizeMessage } from './message'

export const shortHash = (parts: string[]) =>
  createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16)

/** ข้อความยาวกว่านี้มักมีข้อมูลของผู้ใช้ต่อท้าย */
const MAX_MESSAGE = 1_000

/** โค้ดที่หลายส่วนเรียกใช้ร่วมกัน เช่นตัวเรียก HTTP เกิดที่นี่ยังไม่บอกว่าใครมีปัญหา */
const SHARED_CODE = /(?:^|\/)(?:libs?|utils?|common|shared|helpers?)(?:\/|$)/

/** ต่อปลายทางไม่ได้ ข้อความบอกปลายทางอยู่แล้ว ปลายทางล่มครั้งเดียวจึงเป็นปัญหาเดียวไม่ว่าโค้ดกี่จุดเรียก */
const UNREACHABLE = /^(?:connect|getaddrinfo) E[A-Z_]+ \S/

/** ไฟล์เดียวกันทั้งก่อนและหลัง build รวมถึงไฟล์ที่ bundler ต่อท้ายชื่อด้วยรหัสของแต่ละ build */
const sourceName = (file: string) =>
  file
    .replace(/^(?:src|dist|build)\//, '')
    .replace(/\.[cm]?[jt]sx?$/, '')
    .replace(/-(?=[\w-]*[A-Z0-9])[\w-]{8}$/, '')

type Failure = {
  type: string
  message: string
  stack: StackFrame[]
  /** route ที่กำลังทำงานตอนเกิด null เมื่อเกิดนอกคำขอ */
  route: string | null
}

/**
 * จุดเกิดเหตุคือฟังก์ชันของแอปที่อยู่บนสุด ถ้าเป็นโค้ดที่ใช้ร่วมกันให้ไล่ไปจนเจอผู้เรียก
 * ไม่ใช้เลขบรรทัดและไม่ดูผู้เรียกต่อจากนั้น แก้โค้ดส่วนอื่นหรือเรียกมาจากหลายทางจึงยังเป็นปัญหาเดิม
 */
function placeOf(stack: StackFrame[]) {
  const place: string[] = []
  for (const frame of stack) {
    // callback ที่ไม่มีชื่อแยกจากกันไม่ได้ จึงใช้ฟังก์ชันที่ครอบมันอยู่
    if (!frame.inApp || frame.fn === '<anonymous>') continue
    const file = sourceName(frame.file)
    const name = `${frame.fn} @ ${file}`
    if (!place.includes(name)) place.push(name)
    if (!SHARED_CODE.test(file)) return { place, found: true }
  }
  return { place, found: false }
}

/** ส่วนประกอบที่ใช้ตัดสินว่าเป็นปัญหาเดียวกัน หน้าจอแสดงให้ผู้ใช้ตรวจการจัดกลุ่มเองได้ */
export function groupingOf({ type, message, stack, route }: Failure): Grouping {
  const text = normalizeMessage(message.slice(0, MAX_MESSAGE))
  if (UNREACHABLE.test(message)) return { type, message: text, place: [], route: null }
  const { place, found } = placeOf(stack)
  const where = { place, route: found ? null : route }
  // ข้อความของ SyntaxError ขึ้นกับข้อมูลที่อ่าน โค้ดจุดเดียวจึงได้ข้อความต่างกันได้ไม่จำกัด
  const readsData = type === 'SyntaxError' && (found || route !== null)
  return { type, message: readsData ? null : text, ...where }
}

/** รวมชื่อบริการด้วย เพราะแต่ละบริการ deploy และแก้แยกกัน */
export const fingerprintOf = (service: string, { type, message, place, route }: Grouping) =>
  shortHash([service, type, message ?? '', ...place, route ?? ''])
