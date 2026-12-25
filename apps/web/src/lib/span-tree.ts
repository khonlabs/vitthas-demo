import { REPEATED_QUERY_MIN, type Span } from '@vitthas/contracts'

type Place = { key: string; depth: number /** The key of the parent row */; parent: string | null }

export type SpanRow = Place & { kind: 'span'; span: Span; hasChildren: boolean }
/** The same query run one after another, folded into one row. */
export type RepeatRow = Place & { kind: 'repeat'; spans: Span[]; start: number; end: number }
export type Row = SpanRow | RepeatRow

/** The view without an adapter: keep only HTTP and DB, and attach children to the nearest ancestor that is left. */
export function withoutAdapter(spans: Span[]): Span[] {
  const byId = new Map(spans.map((s) => [s.id, s]))
  const keep = (s: Span) => s.layer === 'request' || s.layer === 'db' || s.layer === 'external'
  return spans.filter(keep).map((s) => {
    let p = s.parentId ? byId.get(s.parentId) : undefined
    while (p && !keep(p)) p = p.parentId ? byId.get(p.parentId) : undefined
    return { ...s, parentId: p?.id ?? null }
  })
}

export const sumDuration = (spans: Span[]) => spans.reduce((sum, s) => sum + s.duration, 0)

/** When the last step ended. A job from a queue can run long after the request that queued it. */
export const endOf = (spans: Span[]) => spans.reduce((end, s) => Math.max(end, s.start + s.duration), 0)

/** Finds the queued job that a step ran in. Null means the step was part of the request itself. */
export function queuedJobs(spans: Span[]) {
  const byId = new Map(spans.map((s) => [s.id, s]))
  return (id: string): Span | null => {
    let at = byId.get(id)
    while (at && !at.queued) at = at.parentId ? byId.get(at.parentId) : undefined
    return at ?? null
  }
}

export type NPlusOne = {
  key: string
  spans: Span[]
  statement: string
  caller: Span
  /** The queued job that ran it, or null for the request itself */
  job: Span | null
  total: number
}

/** The longest group of repeated queries in the request. */
export function findNPlusOne(spans: Span[]): NPlusOne | null {
  const groups = allRows(spans).filter((row) => row.kind === 'repeat')
  if (groups.length === 0) return null
  const { key, parent, spans: run } = groups.reduce((a, b) => (b.spans.length > a.spans.length ? b : a))
  return {
    key,
    spans: run,
    statement: String(run[0].attributes['db.query.text']),
    caller: spans.find((s) => s.id === parent)!,
    job: queuedJobs(spans)(run[0].id),
    total: sumDuration(run),
  }
}

/** A single step that takes more than this share of the request is a bottleneck. */
const BOTTLENECK_SHARE = 0.4

export function findBottleneck(spans: Span[]): Span | null {
  const jobOf = queuedJobs(spans)
  const { duration } = spans[0]
  // A stream or a hook after the answer can take long too, but nobody waited for it. Rounding may put a step just past the end.
  const awaited = spans.filter((s) => !jobOf(s.id) && s.start + s.duration <= duration + 1)
  const slowest = awaited.reduce((a, b) => (b.self > a.self ? b : a))
  return slowest.self >= duration * BOTTLENECK_SHARE ? slowest : null
}

/** Rows the user folded or unfolded away from the default: spans start open, groups of repeated queries start folded. */
export type Toggled = ReadonlySet<string>

export const isOpen = (row: Row, toggled: Toggled) =>
  row.kind === 'span' ? !toggled.has(row.key) : toggled.has(row.key)

/** The visible rows, given what the user folded and unfolded. */
export const toRows = (spans: Span[], toggled: Toggled) => layout(spans, (row) => isOpen(row, toggled))

/** Every possible row, including the ones inside groups. */
export const allRows = (spans: Span[]) => layout(spans, () => true)

/** The nearest visible row. If the selected row is folded away or missing in this view, it walks up to a parent. */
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
      if (run.length < REPEATED_QUERY_MIN) {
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

/** Splits children into runs of the same query. */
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
