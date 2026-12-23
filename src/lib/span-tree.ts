import type { Span } from '~/schemas'

export type Row =
  | { kind: 'span'; key: string; span: Span; depth: number; hasChildren: boolean }
  | { kind: 'repeat'; key: string; name: string; spans: Span[]; depth: number; start: number; end: number; total: number }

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

export function toRows(spans: Span[], collapsed: Set<string>, expanded: Set<string>): Row[] {
  const children = Map.groupBy(spans, (s) => s.parentId)
  const rows: Row[] = []
  const walk = (span: Span, depth: number) => {
    const kids = children.get(span.id) ?? []
    rows.push({ kind: 'span', key: span.id, span, depth, hasChildren: kids.length > 0 })
    if (collapsed.has(span.id)) return
    for (let i = 0; i < kids.length; ) {
      let j = i
      while (j < kids.length && kids[j].layer === 'db' && kids[j].attributes['db.statement'] === kids[i].attributes['db.statement']) j++
      const run = kids.slice(i, j)
      if (run.length >= REPEAT_MIN) {
        const last = run[run.length - 1]
        const key = `repeat-${run[0].id}`
        rows.push({
          kind: 'repeat', key, name: run[0].name, spans: run, depth: depth + 1,
          start: run[0].start, end: last.start + last.duration, total: run.reduce((s, x) => s + x.duration, 0),
        })
        if (expanded.has(key)) for (const s of run) walk(s, depth + 2)
        i = j
      } else {
        walk(kids[i], depth + 1)
        i++
      }
    }
  }
  for (const root of children.get(null) ?? []) walk(root, 0)
  return rows
}
