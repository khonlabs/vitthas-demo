/*
 * Checks that the numbers and names in a text exist in the cited facts. No AI is asked, so the result never changes.
 * It only catches what can be compared as text. A wrong cause without a number or a name still passes.
 */

type Unit = 'time' | 'ratio' | 'times' | 'count'
type Quantity = {
  text: string
  value: number
  decimals: number
  scale: number
  unit: Unit | null
  /** Written as "more than 5 times", which is true when the real value is 5.6 */
  atLeast?: boolean
}

/** "18 times slower" compares two values, "ran 18 times" counts something */
const COMPARISON =
  'as|the(?! same)|its|what|slower|faster|longer|shorter|higher|lower|more|fewer|larger|greater|worse'

/** Units can be written in several ways. `scale` turns time into milliseconds so different units compare. */
const UNITS: { pattern: string; unit: Unit; scale: number }[] = [
  { pattern: 'ms|milliseconds?', unit: 'time', scale: 1 },
  { pattern: 'µs|microseconds?', unit: 'time', scale: 0.001 },
  { pattern: 's|secs?|seconds?', unit: 'time', scale: 1000 },
  { pattern: 'mins?|minutes?', unit: 'time', scale: 60_000 },
  { pattern: '%|percent(?:age points?)?|points?', unit: 'ratio', scale: 1 },
  { pattern: String.raw`x|×|-?fold|times(?=\s+(?:${COMPARISON})\b)`, unit: 'times', scale: 1 },
  { pattern: 'times?|requests?', unit: 'count', scale: 1 },
]
const QUANTITY = new RegExp(
  String.raw`(?<atLeast>\b(?:more than|over|at least)\s+)?(?<![\w.,-])(?<number>\d[\d,]*(?:\.\d+)?)\s*(?:${UNITS.map((u) => `(${u.pattern})`).join('|')})?(?![.:/_-]?\w)`,
  'gi',
)
/** The line number in a code location */
const LINE_NUMBER = /:(\d+)\b/g

/** Rounding is fine unless it changes the meaning: 1.5 times is not 2 times */
const MAX_ROUNDING = 0.1

/** Common terms that look like names in code but do not name anything in the user's system */
const TERMS = new Set([
  'n+1',
  'i/o',
  'e.g',
  'i.e',
  '95th',
  'and/or',
  'async/await',
  'client/server',
  'read/write',
  'request/response',
  'try/catch',
])

const WORD = /[^\s"'“”‘’`]+/g
const EDGES = /^[([{<,;:.~≈+]+|[)\]}>,;:.!?]+$/g
/** Names in code have digits, symbols or a capital inside the word. Ordinary English words do not. */
const NAME = /[._/\\:#@$\d]|[a-z][A-Z]/
/** Paths and file names point at a place in the user's code */
const PLACE = /[/\\]|\.(?:[cm]?[jt]sx?|py|go|java|kt|php|rb|cs|rs|sql|json|ya?ml|toml|env)\b/i

function quantitiesIn(text: string): Quantity[] {
  return [...text.matchAll(QUANTITY)].map((match) => {
    const number = match.groups!.number!.replaceAll(',', '')
    const unit = UNITS.find((_, index) => match[index + 3] !== undefined)
    return {
      text: match[0].trim(),
      value: Number(number),
      decimals: number.split('.')[1]?.length ?? 0,
      scale: unit?.scale ?? 1,
      unit: unit?.unit ?? null,
      atLeast: match.groups!.atLeast !== undefined,
    }
  })
}

/** "Over 100 ms" is a fair way to say 166 ms, and "over 160 ms" too, but "over 50 ms" is not */
function roundedDown(actual: number, { value, decimals }: Quantity) {
  let step = 10 ** -decimals
  while (value > 0 && value % (step * 10) === 0) step *= 10
  return Math.floor(actual / step) * step
}

function matches(claimed: Quantity, known: Quantity) {
  if (claimed.unit !== null && claimed.unit !== known.unit) return false
  // In "from 2.1 to 4.8 s" the first number has no unit, so it is compared as written
  const actual = claimed.unit === null ? known.value : (known.value * known.scale) / claimed.scale
  if (claimed.unit === null && claimed.decimals === 0) return claimed.value === actual
  if (claimed.atLeast && Math.abs(roundedDown(actual, claimed) - claimed.value) < 1e-9) return true
  const off = Math.abs(actual - claimed.value)
  return off <= 0.5 * 10 ** -claimed.decimals + 1e-9 && off <= actual * MAX_ROUNDING + 1e-9
}

/** "1 query" or "1 request" is a figure of speech, not a measurement */
const isSingular = ({ value, unit }: Quantity) => value === 1 && (unit === null || unit === 'count')

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ')

/** The whole name has to match: `v2.1` is not `v2.14.0` */
function mentions(facts: string, name: string) {
  const escaped = plain(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![a-z0-9_])${escaped}(?![a-z0-9_])`).test(facts)
}

/** Takes the names out of the text and leaves numbers and ordinary words */
function namesIn(text: string) {
  const names: string[] = []
  const take = (name: string) => {
    // Edges are already trimmed, so a call before a comma ends with only its opening bracket
    names.push(name.replace(/\(\)?$/, ''))
    return ' '
  }
  const isQuantity = (word: string) => word.replace(QUANTITY, '').trim() === ''
  const rest = text
    .replace(/`([^`]+)`/g, (_, code: string) => (isQuantity(code) ? code : take(code.trim())))
    .replace(WORD, (word) => {
      const name = word.replace(EDGES, '')
      return NAME.test(name) && !isQuantity(name) && !TERMS.has(name.toLowerCase()) ? take(name) : word
    })
  return { names, rest }
}

type Options = {
  /** Advice may name a language feature or a library that is not in the evidence, but never a file that does not exist */
  names: 'all' | 'places'
}

/** Numbers and names in `text` that are not in `facts` */
export function inventedIn(text: string, facts: string, { names: checked }: Options): string[] {
  const known = [
    ...quantitiesIn(facts),
    ...[...facts.matchAll(LINE_NUMBER)].map(([, line]) => ({
      text: line!,
      value: Number(line),
      decimals: 0,
      scale: 1,
      unit: null,
    })),
  ]
  const { names, rest } = namesIn(text)
  const reference = plain(facts)
  const inventedNames = names.filter(
    (name) => (checked === 'all' || PLACE.test(name)) && !mentions(reference, name),
  )
  const inventedNumbers = quantitiesIn(rest)
    .filter((quantity) => !isSingular(quantity) && !known.some((item) => matches(quantity, item)))
    .map((quantity) => quantity.text)
  return [...new Set([...inventedNames, ...inventedNumbers])]
}
