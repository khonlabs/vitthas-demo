/** ค่าที่เปลี่ยนไปทุกครั้งแต่ไม่ได้บอกว่าเป็นคนละปัญหา ชนิดที่เจาะจงกว่าอยู่ก่อน */
const VARIABLE = new RegExp(
  [
    String.raw`(?<email>[\w.+-]+@[\w-]+\.[\w.]+)`,
    String.raw`(?<uuid>\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b)`,
    String.raw`(?<ip>\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b)`,
    // รหัสแบบมีคำนำหน้า เช่น ord_8f2k1 ต้องมีตัวเลขจึงไม่ชนกับชื่อ snake_case
    String.raw`(?<id>\b[a-z]{2,8}_(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{4,}\b)`,
    String.raw`(?<hex>\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,}\b)`,
    String.raw`(?<num>\b\d+(?:\.\d+)?(?=[a-z]{0,2}\b))`,
  ].join('|'),
  'gi',
)

export type MessagePart = { text: string; kind: string | null }

/** แยกข้อความเป็นส่วนที่คงที่ (kind เป็น null) และส่วนที่เปลี่ยนไปทุกครั้ง */
export function messageParts(message: string): MessagePart[] {
  const parts: MessagePart[] = []
  let end = 0
  for (const match of message.matchAll(VARIABLE)) {
    const matched = Object.entries(match.groups ?? {}).find(([, value]) => value !== undefined)
    if (!matched) continue
    if (match.index > end) parts.push({ text: message.slice(end, match.index), kind: null })
    parts.push({ text: match[0], kind: matched[0] })
    end = match.index + match[0].length
  }
  if (end < message.length) parts.push({ text: message.slice(end), kind: null })
  return parts
}

/** ปัญหาเดียวกันได้ข้อความเดียวกัน */
export const normalizeMessage = (message: string) =>
  messageParts(message)
    .map((part) => (part.kind ? `<${part.kind}>` : part.text))
    .join('')
