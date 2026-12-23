import type { StackFrame } from '~/schemas'

/** ค่าที่เปลี่ยนไปทุกครั้งแต่ไม่ได้บอกว่าเป็นคนละปัญหา ชนิดที่เจาะจงกว่าอยู่ก่อน */
const VARIABLE = new RegExp(
  [
    String.raw`(?<email>[\w.+-]+@[\w-]+\.[\w.]+)`,
    String.raw`(?<id>\b(?:ch|ord|usr|ref|txn|bk)_[A-Za-z0-9]+\b)`,
    String.raw`(?<ip>\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b)`,
    String.raw`(?<num>\b\d+(?=ms\b)|\b\d+\b)`,
  ].join('|'),
  'g',
)

export type MessagePart = { text: string; kind: string | null }

/** แยกข้อความเป็นส่วนที่คงที่ (kind เป็น null) และส่วนที่เปลี่ยนไปทุกครั้ง */
export function messageParts(message: string): MessagePart[] {
  const parts: MessagePart[] = []
  let end = 0
  for (const match of message.matchAll(VARIABLE)) {
    if (match.index > end) parts.push({ text: message.slice(end, match.index), kind: null })
    const kind = Object.entries(match.groups!).find(([, value]) => value !== undefined)![0]
    parts.push({ text: match[0], kind })
    end = match.index + match[0].length
  }
  if (end < message.length) parts.push({ text: message.slice(end), kind: null })
  return parts
}

/** ปัญหาเดียวกันได้ข้อความเดียวกัน */
export const normalizeMessage = (message: string) =>
  messageParts(message)
    .map((p) => (p.kind ? `<${p.kind}>` : p.text))
    .join('')

/** ส่วนประกอบของ fingerprint: ชนิด + ข้อความที่ตัดค่าแล้ว + เฟรมของแอป 3 อันบน (ไม่ใช้เลขบรรทัด) */
export function fingerprintInput(type: string, message: string, stack: StackFrame[]) {
  return [
    type,
    normalizeMessage(message),
    ...stack
      .filter((f) => f.inApp)
      .slice(0, 3)
      .map((f) => `${f.fn} @ ${f.file}`),
  ]
}

export function hashParts(parts: string[]) {
  const s = parts.join('\n')
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return ((b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0')).slice(0, 12)
}
