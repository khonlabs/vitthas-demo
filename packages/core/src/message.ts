/** Words that say the quoted text next to them is code or a database name, not a value from the user */
const NAMES_CODE =
  'argument|attribute|class|column|constraint|enum|evaluating|event|field|function|header|index|method|module|option|package|parameter|property|reading|relation|role|schema|setting|table|type|variable'

const QUOTED = String.raw`(?:(?<!\w)'[^'\n]*'(?!\w)|"[^"\n]*")(?:\.{3})?`
const TEXT = String.raw`(?<text>(?<!\b(?:${NAMES_CODE})\s)${QUOTED}(?!\s(?:${NAMES_CODE})\b))`

/** The port after an IP says which service it is, so it is kept to tell issues apart */
const NOT_PORT = String.raw`(?<!\b\d{1,3}(?:\.\d{1,3}){3}:)`

/** More specific kinds come first */
const VALUES = [
  String.raw`(?<email>[\w.+-]+@[\w-]+\.[\w.]+)`,
  String.raw`(?<query>(?<=\/\S*)\?[^\s"')\]]+)`,
  String.raw`(?<uuid>\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b)`,
  String.raw`(?<ip>\b\d{1,3}(?:\.\d{1,3}){3}\b)`,
  String.raw`(?<date>\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b)`,
  String.raw`(?<num>${NOT_PORT}\b\d+(?:[.,]\d+)*(?=[a-z]{0,2}\b))`,
  `(?<id>${[
    // Words with digits, except names ending in a single digit, such as utf8 or oauth2
    String.raw`${NOT_PORT}\b(?![a-z]+\d\b)(?=[\w-]*\d)[a-z0-9]+(?:[_-][a-z0-9]+)*\b`,
    // Random ids that happen to have no digits. Unlike snake_case names, their consonants run together unreadably.
    String.raw`\b[a-z]{2,8}_(?=[a-z]*[^aeiou\W\d_]{4})[a-z]{5,}\b`,
  ].join('|')})`,
]

const VARIABLE = new RegExp([TEXT, ...VALUES].join('|'), 'gi')

/** Messages that are JSON, such as from Zod, put quotes around field names, which say where the mistake is */
const VARIABLE_IN_JSON = new RegExp(VALUES.join('|'), 'gi')
const JSON_START = /^\s*[[{]/

export type MessagePart = { text: string; kind: string | null }

/** Splits the message into fixed parts (kind is null) and parts that change every time without making it a different issue */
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

/** The same issue gives the same message */
export const normalizeMessage = (message: string) =>
  messageParts(message)
    .map((part) => (part.kind ? `<${part.kind}>` : part.text))
    .join('')
