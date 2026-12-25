type Dialect = { identifier: string; text: string; lineComment: string }

const BLOCK_COMMENT = String.raw`/\*[\s\S]*?(?:\*/|$)`
const NUMBER = String.raw`\b(?:0x[\da-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b`

/** One RegExp for everything, read once from left to right, so quotes inside text are not misread */
const tokens = ({ identifier, text, lineComment }: Dialect) =>
  new RegExp(`(?<kept>${identifier})|(?<comment>${lineComment}|${BLOCK_COMMENT})|${text}|${NUMBER}`, 'gi')

/** Text without a closing quote, because it was cut or mistyped, counts as a value to the end */
const STANDARD = tokens({
  identifier: String.raw`\$\d+|"(?:[^"]|"")*"`,
  text: String.raw`\be'(?:[^'\\]|\\.|'')*(?:'|$)|'(?:[^']|'')*(?:'|$)|\$(?<tag>\w*)\$[\s\S]*?(?:\$\k<tag>\$|$)`,
  lineComment: String.raw`--[^\n]*`,
})

/** MySQL allows backslashes in text, and double quotes mean text, not a column name */
const MYSQL = tokens({
  identifier: '`[^`]*`',
  text: String.raw`'(?:[^'\\]|\\[\s\S]|'')*(?:'|$)|"(?:[^"\\]|\\[\s\S]|"")*(?:"|$)`,
  lineComment: String.raw`(?:--|#)[^\n]*`,
})

/** Longer text is an insert of many rows, or has a file in it. The rest would only cost time, and is not kept anyway. */
const MAX_LENGTH = 16_384

/** Replaces every value in a query with `?`, leaving only its shape. Comments are removed because apps often put data in them. */
export const sanitizeSql = (sql: string, system: string) =>
  sql
    .slice(0, MAX_LENGTH)
    .replace(system === 'mysql' ? MYSQL : STANDARD, (token, ...match) => {
      const { kept, comment } = match.at(-1) as Record<string, string | undefined>
      if (kept !== undefined) return token
      return comment === undefined ? '?' : ' '
    })
    .replace(/\s+/g, ' ')
    .trim()

const OPERATION = /^\W*(\w+)/
/** `EXTRACT(HOUR FROM created_at)` uses the word FROM with a column name */
const FROM_IN_FUNCTION = /\b(?:extract|substring|trim|overlay)\s*\([^()]*\)/gi
const TABLE = /\b(?:from|into|update|join|table)\s+(?:only\s+|if\s+(?:not\s+)?exists\s+)?([\w."`]+)/i

/** Short name of a query, such as `SELECT orders` */
export function summarizeSql(sql: string) {
  const operation = OPERATION.exec(sql)?.[1]?.toUpperCase()
  const table = TABLE.exec(sql.replace(FROM_IN_FUNCTION, ''))?.[1]?.replace(/["`]/g, '').split('.').at(-1)
  return [operation, table].filter(Boolean).join(' ')
}
