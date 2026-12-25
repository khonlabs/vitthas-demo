type Dialect = { identifier: string; text: string; lineComment: string }

const BLOCK_COMMENT = String.raw`/\*[\s\S]*?(?:\*/|$)`
const NUMBER = String.raw`\b(?:0x[\da-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b`

/** รวมทุกแบบไว้ใน RegExp เดียวเพื่ออ่านจากซ้ายไปขวารอบเดียว เครื่องหมายคำพูดที่อยู่ในข้อความจึงไม่ถูกเข้าใจผิด */
const tokens = ({ identifier, text, lineComment }: Dialect) =>
  new RegExp(`(?<kept>${identifier})|(?<comment>${lineComment}|${BLOCK_COMMENT})|${text}|${NUMBER}`, 'gi')

/** ข้อความที่ไม่มีเครื่องหมายปิด เพราะถูกตัดหรือเขียนผิด ถือเป็นค่าไปจนจบ */
const STANDARD = tokens({
  identifier: String.raw`\$\d+|"(?:[^"]|"")*"`,
  text: String.raw`\be'(?:[^'\\]|\\.|'')*(?:'|$)|'(?:[^']|'')*(?:'|$)|\$(?<tag>\w*)\$[\s\S]*?(?:\$\k<tag>\$|$)`,
  lineComment: String.raw`--[^\n]*`,
})

/** MySQL ใช้ backslash ในข้อความได้ และเครื่องหมายคำพูดคู่คือข้อความ ไม่ใช่ชื่อคอลัมน์ */
const MYSQL = tokens({
  identifier: '`[^`]*`',
  text: String.raw`'(?:[^'\\]|\\[\s\S]|'')*(?:'|$)|"(?:[^"\\]|\\[\s\S]|"")*(?:"|$)`,
  lineComment: String.raw`(?:--|#)[^\n]*`,
})

/** แทนค่าทุกตัวในคำสั่งด้วย `?` เหลือแต่โครงของคำสั่ง comment ถูกตัดเพราะมักมีข้อมูลที่แอปแนบมา */
export const sanitizeSql = (sql: string, system: string) =>
  sql
    .replace(system === 'mysql' ? MYSQL : STANDARD, (token, ...match) => {
      const { kept, comment } = match.at(-1) as Record<string, string | undefined>
      if (kept !== undefined) return token
      return comment === undefined ? '?' : ' '
    })
    .replace(/\s+/g, ' ')
    .trim()

const OPERATION = /^\W*(\w+)/
/** `EXTRACT(HOUR FROM created_at)` ใช้คำว่า FROM กับชื่อคอลัมน์ */
const FROM_IN_FUNCTION = /\b(?:extract|substring|trim|overlay)\s*\([^()]*\)/gi
const TABLE = /\b(?:from|into|update|join|table)\s+(?:only\s+|if\s+(?:not\s+)?exists\s+)?([\w."`]+)/i

/** ชื่อสั้นของคำสั่ง เช่น `SELECT orders` */
export function summarizeSql(sql: string) {
  const operation = OPERATION.exec(sql)?.[1]?.toUpperCase()
  const table = TABLE.exec(sql.replace(FROM_IN_FUNCTION, ''))?.[1]?.replace(/["`]/g, '').split('.').at(-1)
  return [operation, table].filter(Boolean).join(' ')
}
