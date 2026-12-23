import type { StackFrame } from '~/schemas'

/** ตัดค่าที่เปลี่ยนไปทุกครั้งออกจากข้อความ เพื่อให้ปัญหาเดียวกันได้ข้อความเดียวกัน */
export function normalizeMessage(message: string) {
  return message
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
    .replace(/\b(ch|ord|usr)_[A-Za-z0-9]+\b/g, '<id>')
    .replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, '<ip>')
    .replace(/\b\d+(?=ms\b)|\b\d+\b/g, '<num>')
}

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
