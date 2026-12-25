/** คำที่บอกว่าข้อความในเครื่องหมายคำพูดข้าง ๆ เป็นโค้ดหรือชื่อในฐานข้อมูล ไม่ใช่ค่าที่ผู้ใช้ส่งมา */
const NAMES_CODE =
  'argument|attribute|class|column|constraint|enum|evaluating|event|field|function|header|index|method|module|option|package|parameter|property|reading|relation|role|schema|setting|table|type|variable'

const QUOTED = String.raw`(?:(?<!\w)'[^'\n]*'(?!\w)|"[^"\n]*")(?:\.{3})?`
const TEXT = String.raw`(?<text>(?<!\b(?:${NAMES_CODE})\s)${QUOTED}(?!\s(?:${NAMES_CODE})\b))`

/** เลข port หลัง IP บอกว่าเป็นบริการไหน จึงเก็บไว้แยกปัญหา */
const NOT_PORT = String.raw`(?<!\b\d{1,3}(?:\.\d{1,3}){3}:)`

/** ชนิดที่เจาะจงกว่าอยู่ก่อน */
const VALUES = [
  String.raw`(?<email>[\w.+-]+@[\w-]+\.[\w.]+)`,
  String.raw`(?<query>(?<=\/\S*)\?[^\s"')\]]+)`,
  String.raw`(?<uuid>\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b)`,
  String.raw`(?<ip>\b\d{1,3}(?:\.\d{1,3}){3}\b)`,
  String.raw`(?<date>\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b)`,
  String.raw`(?<num>${NOT_PORT}\b\d+(?:[.,]\d+)*(?=[a-z]{0,2}\b))`,
  `(?<id>${[
    // คำที่มีตัวเลขปน ยกเว้นชื่อที่ลงท้ายด้วยเลขตัวเดียว เช่น utf8 หรือ oauth2
    String.raw`${NOT_PORT}\b(?![a-z]+\d\b)(?=[\w-]*\d)[a-z0-9]+(?:[_-][a-z0-9]+)*\b`,
    // รหัสสุ่มที่บังเอิญไม่มีตัวเลข ต่างจากชื่อ snake_case ตรงที่พยัญชนะติดกันจนอ่านไม่ออก
    String.raw`\b[a-z]{2,8}_(?=[a-z]*[^aeiou\W\d_]{4})[a-z]{5,}\b`,
  ].join('|')})`,
]

const VARIABLE = new RegExp([TEXT, ...VALUES].join('|'), 'gi')

/** ข้อความที่เป็น JSON เช่นของ Zod ใช้เครื่องหมายคำพูดกับชื่อช่อง ซึ่งเป็นตัวบอกว่าผิดที่ไหน */
const VARIABLE_IN_JSON = new RegExp(VALUES.join('|'), 'gi')
const JSON_START = /^\s*[[{]/

export type MessagePart = { text: string; kind: string | null }

/** แยกข้อความเป็นส่วนที่คงที่ (kind เป็น null) และส่วนที่เปลี่ยนไปทุกครั้งแต่ไม่ได้บอกว่าเป็นคนละปัญหา */
export function messageParts(message: string): MessagePart[] {
  const parts: MessagePart[] = []
  let end = 0
  for (const match of message.matchAll(JSON_START.test(message) ? VARIABLE_IN_JSON : VARIABLE)) {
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
