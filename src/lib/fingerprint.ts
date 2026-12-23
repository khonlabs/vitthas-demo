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
