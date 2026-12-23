import { ChevronDown, ChevronRight, CircleAlert, Repeat2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ms } from '~/lib/format'
import { toRows, withoutAdapter, type Row } from '~/lib/span-tree'
import type { Span } from '~/schemas'
import { useUi } from '~/stores/ui'
import { LAYERS, LayerDot } from './layers'
import { cx } from './common'

const GRID = 'grid grid-cols-[minmax(230px,48%)_minmax(220px,1fr)]'

export function Waterfall({ spans, selectedId, onSelect }: { spans: Span[]; selectedId: string; onSelect: (id: string) => void }) {
  const plain = useUi((s) => s.traceView) === 'plain'
  const [collapsed, setCollapsed] = useState(new Set<string>())
  const [expanded, setExpanded] = useState(new Set<string>())
  const rows = useMemo(() => toRows(plain ? withoutAdapter(spans) : spans, collapsed, expanded), [spans, plain, collapsed, expanded])
  const total = spans[0].duration
  const toggle = (set: typeof setCollapsed, key: string) =>
    set((prev) => {
      const next = new Set(prev)
      if (!next.delete(key)) next.add(key)
      return next
    })

  return (
    <div className="overflow-x-auto pb-2">
      <div className="min-w-[480px]">
        <div className={cx(GRID, 'text-muted-foreground border-border border-y text-xs')}>
          <span className="px-4 py-1.5">ขั้นตอน</span>
          <div className="relative mr-20 py-1.5 tabular-nums">
            {[0, 0.25, 0.5, 0.75].map((f) => <span key={f} className="absolute whitespace-nowrap" style={{ left: `${f * 100}%` }}>{f ? ms(total * f) : 0}</span>)}
          </div>
        </div>
        {rows.map((row, i) => (
          <RowView
            key={row.key} row={row} total={total} plain={plain} newService={serviceOf(row) !== (i ? serviceOf(rows[i - 1]) : null) ? serviceOf(row) : null}
            open={row.kind === 'span' ? !collapsed.has(row.key) : expanded.has(row.key)}
            selected={row.kind === 'span' ? row.span.id === selectedId : row.spans.some((s) => s.id === selectedId) && !expanded.has(row.key)}
            onToggle={() => toggle(row.kind === 'span' ? setCollapsed : setExpanded, row.key)}
            onSelect={() => onSelect(row.kind === 'span' ? row.span.id : row.spans[0].id)}
          />
        ))}
      </div>
    </div>
  )
}

const serviceOf = (r: Row) => (r.kind === 'span' ? r.span.service : r.spans[0].service)

function RowView({ row, total, plain, newService, open, selected, onToggle, onSelect }: {
  row: Row; total: number; plain: boolean; newService: string | null; open: boolean; selected: boolean; onToggle: () => void; onSelect: () => void
}) {
  const isRepeat = row.kind === 'repeat'
  const layer = isRepeat ? 'db' : row.span.layer
  const start = isRepeat ? row.start : row.span.start
  const duration = isRepeat ? row.end - row.start : row.span.duration
  const canToggle = isRepeat || row.hasChildren
  const threw = !isRepeat && row.span.error
  const color = plain ? 'var(--bar)' : LAYERS[layer].color
  const Chevron = open ? ChevronDown : ChevronRight
  // span ที่มีลูกแสดงเป็นแถบจาง ส่วนเวลาที่ทำงานจริงอยู่ที่ span ชั้นในสุด
  const faded = !isRepeat && row.hasChildren && open
  return (
    <div className={cx(GRID, 'relative h-8 items-center', selected ? 'bg-accent' : 'hover:bg-muted/70')}>
      <div className="flex min-w-0 items-center gap-1.5 pr-3" style={{ paddingLeft: 10 + row.depth * 12 }}>
        {canToggle ? (
          <button type="button" onClick={onToggle} aria-expanded={open} aria-label={open ? 'ย่อ' : 'ขยาย'} className="text-muted-foreground hover:text-foreground relative z-10 grid size-5 shrink-0 place-items-center">
            <Chevron size={14} />
          </button>
        ) : <span className="size-5 shrink-0" />}
        {!plain && <LayerDot layer={layer} />}
        <button type="button" onClick={onSelect} aria-pressed={selected} className="row-link min-w-0 truncate text-left font-mono text-[12.5px]">
          {isRepeat ? row.name : row.span.name}
        </button>
        {isRepeat && (
          <span className="bg-warn-soft text-warn-ink inline-flex shrink-0 items-center gap-1 rounded px-1.5 text-xs font-medium">
            <Repeat2 size={12} aria-hidden /><span className="hidden sm:inline">ซ้ำ</span>{row.spans.length} ครั้ง
          </span>
        )}
        {threw && <CircleAlert size={14} className="text-critical-ink shrink-0" aria-label="จุดที่เกิดข้อผิดพลาด" />}
        {newService && <span className="text-muted-foreground ml-auto shrink-0 pl-1 text-xs">{newService}</span>}
      </div>
      <div className="relative mr-20 h-full">
        <span
          className="absolute top-1/2 h-3 -translate-y-1/2 rounded-[3px]"
          style={{
            left: `${(start / total) * 100}%`, width: `max(3px, ${(duration / total) * 100}%)`,
            background: isRepeat ? `repeating-linear-gradient(90deg, ${color} 0 5px, var(--card) 5px 7px)` : color,
            opacity: faded ? 0.38 : 1,
            boxShadow: threw ? '0 0 0 2px var(--card), 0 0 0 4px var(--critical)' : undefined,
          }}
        />
        <span className="absolute top-1/2 left-full w-20 -translate-y-1/2 pr-4 text-right text-xs whitespace-nowrap tabular-nums">{ms(duration)}</span>
      </div>
    </div>
  )
}
