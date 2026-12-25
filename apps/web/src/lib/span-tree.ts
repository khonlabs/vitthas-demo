import type { Span } from '@vitthas/contracts'

type Place = { key: string; depth: number /** key ของแถวแม่ */; parent: string | null }

export type SpanRow = Place & { kind: 'span'; span: Span; hasChildren: boolean }
/** query เดียวกันที่ถูกเรียกติดกัน ยุบเป็นแถวเดียว */
export type RepeatRow = Place & { kind: 'repeat'; spans: Span[]; start: number; end: number }
export type Row = SpanRow | RepeatRow

/** query เดียวกันติดกันตั้งแต่กี่ครั้งขึ้นไปจึงถือว่าเป็น N+1 */
export const REPEAT_MIN = 5

/** มุมมองแบบไม่มี adapter: เหลือเฉพาะ HTTP, DB แล้วต่อ span ลูกเข้ากับบรรพบุรุษที่ยังอยู่ */
export function withoutAdapter(spans: Span[]): Span[] {
  const byId = new Map(spans.map((s) => [s.id, s]))
  const keep = (s: Span) => s.layer === 'request' || s.layer === 'db' || s.layer === 'external'
  return spans.filter(keep).map((s) => {
    let p = s.parentId ? byId.get(s.parentId) : undefined
    while (p && !keep(p)) p = p.parentId ? byId.get(p.parentId) : undefined
    return { ...s, parentId: p?.id ?? null }
  })
}

export type NPlusOne = { key: string; spans: Span[]; statement: string; caller: Span; total: number }

export const sumDuration = (spans: Span[]) => spans.reduce((sum, s) => sum + s.duration, 0)

/** กลุ่ม query ซ้ำที่ยาวที่สุดในคำขอ */
export function findNPlusOne(spans: Span[]): NPlusOne | null {
  const groups = allRows(spans).filter((row) => row.kind === 'repeat')
  if (groups.length === 0) return null
  const { key, parent, spans: run } = groups.reduce((a, b) => (b.spans.length > a.spans.length ? b : a))
  return {
    key,
    spans: run,
    statement: String(run[0].attributes['db.query.text']),
    caller: spans.find((s) => s.id === parent)!,
    total: sumDuration(run),
  }
}

/** ขั้นตอนเดียวที่กินเวลาเกินเท่านี้ของคำขอถือว่าเป็นคอขวด */
const BOTTLENECK_SHARE = 0.4

export function findBottleneck(spans: Span[]): Span | null {
  const slowest = spans.reduce((a, b) => (b.self > a.self ? b : a))
  return slowest.self >= spans[0].duration * BOTTLENECK_SHARE ? slowest : null
}

/** แถวที่ผู้ใช้พับหรือกางต่างจากค่าเริ่มต้น: span กางอยู่ ส่วนกลุ่ม query ซ้ำพับอยู่ */
export type Toggled = ReadonlySet<string>

export const isOpen = (row: Row, toggled: Toggled) =>
  row.kind === 'span' ? !toggled.has(row.key) : toggled.has(row.key)

/** แถวที่เห็นอยู่ตามที่ผู้ใช้พับและกางไว้ */
export const toRows = (spans: Span[], toggled: Toggled) => layout(spans, (row) => isOpen(row, toggled))

/** ทุกแถวที่มีได้ รวมแถวที่อยู่ในกลุ่ม */
export const allRows = (spans: Span[]) => layout(spans, () => true)

/** แถวที่ใกล้ที่สุดซึ่งยังเห็นอยู่ เมื่อแถวที่เลือกถูกพับหรือไม่มีในมุมมองนั้น จะไล่ขึ้นไปหาแถวแม่ */
export function closestRow(key: string, all: Row[], visible: Row[]): Row {
  const shown = new Map(visible.map((row) => [row.key, row]))
  const byKey = new Map(all.map((row) => [row.key, row]))
  let at: string | null = key
  while (at !== null && !shown.has(at)) at = byKey.get(at)?.parent ?? null
  return (at !== null && shown.get(at)) || visible[0]
}

function layout(spans: Span[], open: (row: Row) => boolean): Row[] {
  const children = Map.groupBy(spans, (s) => s.parentId)
  const rows: Row[] = []

  const visit = (span: Span, depth: number, parent: string | null) => {
    const kids = children.get(span.id) ?? []
    const row: Row = { kind: 'span', key: span.id, parent, span, depth, hasChildren: kids.length > 0 }
    rows.push(row)
    if (!open(row)) return
    for (const run of runsOf(kids)) {
      if (run.length < REPEAT_MIN) {
        for (const s of run) visit(s, depth + 1, row.key)
        continue
      }
      const last = run[run.length - 1]
      const group: Row = {
        kind: 'repeat',
        key: `repeat-${run[0].id}`,
        parent: row.key,
        spans: run,
        depth: depth + 1,
        start: run[0].start,
        end: last.start + last.duration,
      }
      rows.push(group)
      if (open(group)) for (const s of run) visit(s, depth + 2, group.key)
    }
  }

  for (const root of children.get(null) ?? []) visit(root, 0, null)
  return rows
}

/** แบ่งลูกที่อยู่ติดกันและเป็น query เดียวกันออกเป็นช่วง */
function runsOf(spans: Span[]) {
  const runs: Span[][] = []
  for (const span of spans) {
    const run = runs.at(-1)
    const statement = span.attributes['db.query.text']
    if (run && statement && run[0].attributes['db.query.text'] === statement) run.push(span)
    else runs.push([span])
  }
  return runs
}
