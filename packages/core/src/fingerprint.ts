import { createHash } from 'node:crypto'
import type { StackFrame } from '@vitthas/contracts'
import { normalizeMessage } from './message'

/** เฟรมของแอปที่ใช้ระบุปัญหา มากกว่านี้จะแยกปัญหาเดียวกันที่เรียกมาจากคนละทาง */
const APP_FRAMES = 3

export const shortHash = (parts: string[]) =>
  createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16)

/**
 * ส่วนประกอบของ fingerprint: ชนิด ข้อความที่ตัดค่าเฉพาะครั้งแล้ว และเฟรมของแอปที่อยู่บนสุด
 * ไม่ใช้เลขบรรทัด เพราะแก้โค้ดส่วนอื่นในไฟล์เดียวกันแล้วปัญหาเดิมต้องยังเป็นกลุ่มเดิม
 */
export const fingerprintInput = (type: string, message: string, stack: StackFrame[]) => [
  type,
  normalizeMessage(message),
  ...stack
    .filter((frame) => frame.inApp)
    .slice(0, APP_FRAMES)
    .map((frame) => `${frame.fn} @ ${frame.file}`),
]

export const fingerprintOf = (type: string, message: string, stack: StackFrame[]) =>
  shortHash(fingerprintInput(type, message, stack))
