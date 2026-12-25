/*
 * ตรวจว่าตัวเลขและชื่อในข้อความมีอยู่ในข้อเท็จจริงที่อ้าง โดยไม่ถาม AI ซ้ำ ผลจึงเหมือนเดิมทุกครั้ง
 * จับได้เฉพาะสิ่งที่เทียบตัวอักษรได้ ประโยคที่สรุปเหตุผิดโดยไม่มีตัวเลขหรือชื่อยังผ่าน
 */

type Unit = 'time' | 'ratio' | 'times' | 'count'
type Quantity = {
  text: string
  value: number
  decimals: number
  scale: number
  unit: Unit | null
  /** เขียนว่า "กว่า 5 เท่า" ซึ่งถูกเมื่อค่าจริงคือ 5.6 */
  atLeast?: boolean
}

/** หน่วยที่เขียนได้หลายแบบ `scale` แปลงเป็นมิลลิวินาทีเพื่อเทียบข้ามหน่วยเวลา */
const UNITS: { pattern: string; unit: Unit; scale: number }[] = [
  { pattern: 'ms(?![a-z])|มิลลิวินาที', unit: 'time', scale: 1 },
  { pattern: 'µs|ไมโครวินาที', unit: 'time', scale: 0.001 },
  { pattern: 's(?![a-z])|วินาที', unit: 'time', scale: 1000 },
  { pattern: 'นาที', unit: 'time', scale: 60_000 },
  { pattern: '%|เปอร์เซ็นต์|จุด', unit: 'ratio', scale: 1 },
  { pattern: 'x(?![a-z])|เท่า', unit: 'times', scale: 1 },
  { pattern: 'ครั้ง|คำขอ', unit: 'count', scale: 1 },
]
const QUANTITY = new RegExp(
  String.raw`(?<atLeast>(?:กว่า|เกิน)\s*)?(?<![\w.,-])(?<number>\d[\d,]*(?:\.\d+)?)\s*(?:${UNITS.map((u) => `(${u.pattern})`).join('|')})?(?![.:/_-]?\w)`,
  'gi',
)
/** เลขบรรทัดในตำแหน่งของโค้ด */
const LINE_NUMBER = /:(\d+)\b/g

/** ปัดเศษได้ แต่ต้องไม่ทำให้ความหมายเปลี่ยน เช่น 1.5 เท่าไม่ใช่ 2 เท่า */
const MAX_ROUNDING = 0.1

/** คำที่มีเครื่องหมายปนแต่เป็นศัพท์ทั่วไป ไม่ใช่ชื่อในระบบของผู้ใช้ */
const TERMS = new Set(['n+1', 'i/o'])

const WORD = /[^\s\u0E00-\u0E7F"'“”‘’`]+/g
const EDGES = /^[([{<,;:.~≈+]+|[)\]}>,;:.!?]+$/g
/** ชื่อในโค้ดมีตัวเลข เครื่องหมาย หรือตัวใหญ่กลางคำ คำภาษาอังกฤษทั่วไปไม่มี */
const NAME = /[._/\\:#@$\d]|[a-z][A-Z]/
/** path และชื่อไฟล์ ชี้ตำแหน่งในโค้ดของผู้ใช้โดยตรง */
const PLACE = /[/\\]|\.(?:[cm]?[jt]sx?|py|go|java|kt|php|rb|cs|rs|sql|json|ya?ml|toml|env)\b/i

const arabicDigits = (text: string) =>
  text.replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - '๐'.charCodeAt(0)))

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

function matches(claimed: Quantity, known: Quantity) {
  if (claimed.unit !== null && claimed.unit !== known.unit) return false
  // "จาก 2.1 เป็น 4.8 s" ตัวแรกไม่มีหน่วยติดอยู่ จึงเทียบกับตัวเลขตามที่เขียนไว้
  const actual = claimed.unit === null ? known.value : (known.value * known.scale) / claimed.scale
  if (claimed.unit === null && claimed.decimals === 0) return claimed.value === actual
  if (claimed.atLeast && Math.floor(actual) === claimed.value) return true
  const off = Math.abs(actual - claimed.value)
  return off <= 0.5 * 10 ** -claimed.decimals + 1e-9 && off <= actual * MAX_ROUNDING + 1e-9
}

/** พูดถึงหนึ่งครั้งหรือหนึ่ง query เป็นการเปรียบเทียบ ไม่ใช่ค่าที่วัดได้ */
const isSingular = ({ value, unit }: Quantity) => value === 1 && (unit === null || unit === 'count')

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ')

/** ต้องตรงทั้งชื่อ `v2.1` ไม่ใช่ `v2.14.0` */
function mentions(facts: string, name: string) {
  const escaped = plain(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![a-z0-9_])${escaped}(?![a-z0-9_])`).test(facts)
}

/** แยกชื่อออกจากข้อความ ที่เหลือคือตัวเลขและคำทั่วไป */
function namesIn(text: string) {
  const names: string[] = []
  const take = (name: string) => {
    names.push(name.replace(/\(\)$/, ''))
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
  /** คำแนะนำพูดถึงคำสั่งของภาษาหรือ library ที่ไม่อยู่ในหลักฐานได้ แต่ห้ามชี้ไฟล์ที่ไม่มีจริง */
  names: 'all' | 'places'
}

/** ตัวเลขและชื่อใน `text` ที่ไม่มีใน `facts` */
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
  const { names, rest } = namesIn(arabicDigits(text))
  const reference = plain(facts)
  const inventedNames = names.filter(
    (name) => (checked === 'all' || PLACE.test(name)) && !mentions(reference, name),
  )
  const inventedNumbers = quantitiesIn(rest)
    .filter((quantity) => !isSingular(quantity) && !known.some((item) => matches(quantity, item)))
    .map((quantity) => quantity.text)
  return [...new Set([...inventedNames, ...inventedNumbers])]
}
