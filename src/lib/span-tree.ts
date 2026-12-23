import type { Span } from '~/schemas'

export type Row =
  | { kind: 'span'; key: string; span: Span; depth: number; hasChildren: boolean }
  | { kind: 'repeat'; key: string; spans: Span[]; depth: number; start: number; end: number }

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

export type NPlusOne = { spans: Span[]; statement: string; caller: Span; total: number }

/** query เดียวกันที่ถูกเรียกซ้ำจาก span แม่เดียวกันมากที่สุด */
export function findNPlusOne(spans: Span[]): NPlusOne | null {
  const queries = spans.filter((s) => s.layer === 'db')
  const groups = Map.groupBy(queries, (s) => `${s.parentId}|${s.attributes['db.statement']}`)
  const run = [...groups.values()].reduce<Span[]>((a, b) => (b.length > a.length ? b : a), [])
  const caller = spans.find((s) => s.id === run[0]?.parentId)
  if (run.length < REPEAT_MIN || !caller) return null
  return {
    spans: run,
    statement: String(run[0].attributes['db.statement']),
    caller,
    total: run.reduce((sum, s) => sum + s.duration, 0),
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

export function toRows(spans: Span[], toggled: Toggled): Row[] {
  const children = Map.groupBy(spans, (s) => s.parentId)
  const rows: Row[] = []

  const visit = (span: Span, depth: number) => {
    const kids = children.get(span.id) ?? []
    const row: Row = { kind: 'span', key: span.id, span, depth, hasChildren: kids.length > 0 }
    rows.push(row)
    if (!isOpen(row, toggled)) return
    for (const run of runsOf(kids)) {
      if (run.length < REPEAT_MIN) {
        for (const s of run) visit(s, depth + 1)
        continue
      }
      const last = run[run.length - 1]
      const group: Row = {
        kind: 'repeat',
        key: `repeat-${run[0].id}`,
        spans: run,
        depth: depth + 1,
        start: run[0].start,
        end: last.start + last.duration,
      }
      rows.push(group)
      if (isOpen(group, toggled)) for (const s of run) visit(s, depth + 2)
    }
  }

  for (const root of children.get(null) ?? []) visit(root, 0)
  return rows
}

/** แบ่งลูกที่อยู่ติดกันและเป็น query เดียวกันออกเป็นช่วง */
function runsOf(spans: Span[]) {
  const runs: Span[][] = []
  for (const span of spans) {
    const run = runs.at(-1)
    const statement = span.attributes['db.statement']
    if (run && statement && run[0].attributes['db.statement'] === statement) run.push(span)
    else runs.push([span])
  }
  return runs
}
