import type { Layer } from '@vitthas/contracts'
import { cn } from 'cn'
import { ChevronRight, CircleAlert } from 'lucide-react'
import { m } from 'motion/react'
import { LayerDot } from '~/components/layers'
import { ms } from '~/lib/format'
import { LAYERS } from '~/lib/layers'
import type { Domain } from '~/lib/scale'
import type { Row } from '~/lib/span-tree'

/** On narrow screens the name goes above the time bar, so both get the full width. */
export const ROW_GRID =
  'grid grid-cols-[minmax(0,1fr)_4.25rem] sm:grid-cols-[minmax(0,46%)_minmax(0,1fr)_4.25rem]'

/** The span this row is about. A group of repeated queries uses its first one. */
export const spanOf = (row: Row) => (row.kind === 'span' ? row.span : row.spans[0])

type WaterfallRowProps = {
  row: Row
  id: string
  domain: Domain
  plain: boolean
  open: boolean
  selected: boolean
  dimmed: boolean
  /** The service name, shown only on the first row of each service. */
  service?: string
  onToggle: () => void
  onSelect: () => void
  onZoom: () => void
}

export function WaterfallRow(props: WaterfallRowProps) {
  const { row, id, domain, plain, open, selected, dimmed, service, onToggle, onSelect, onZoom } = props
  const span = spanOf(row)
  const repeat = row.kind === 'repeat'
  const expandable = repeat || row.hasChildren
  const start = repeat ? row.start : span.start
  const end = repeat ? row.end : span.start + span.duration
  const threw = !repeat && !!span.error
  const label = [
    span.name,
    repeat && `repeated ${row.spans.length} times`,
    ms(end - start),
    !plain && `${span.layer} layer`,
    span.service,
    threw && 'error thrown here',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <m.div
      id={id}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-expanded={expandable ? open : undefined}
      aria-selected={selected}
      aria-label={label}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: dimmed ? 0.3 : 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.32, ease: [0.25, 1, 0.5, 1] }}
      onClick={(e) => ((e.target as Element).closest('[data-toggle]') ? onToggle() : onSelect())}
      onDoubleClick={onZoom}
      className={cn(
        ROW_GRID,
        'cursor-pointer overflow-hidden rounded-md transition-colors outline-none select-none',
        selected ? 'bg-accent' : 'hover:bg-muted/70',
      )}
    >
      <div className="flex h-[34px] min-w-0 items-center pl-1 max-sm:h-7">
        {Array.from({ length: row.depth }, (_, i) => (
          <span key={i} aria-hidden className="h-full w-(--indent) shrink-0 border-l border-border" />
        ))}
        {expandable ? (
          <span
            data-toggle
            aria-hidden
            className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          >
            <ChevronRight className={cn('size-3.5 transition-transform duration-200', open && 'rotate-90')} />
          </span>
        ) : (
          <span className="w-6 shrink-0" />
        )}
        {!plain && <LayerDot layer={span.layer} className="mr-1.5" />}
        <span title={span.name} className="truncate font-mono text-[13px]">
          {span.name}
        </span>
        {repeat && (
          <span className="ml-2 shrink-0 rounded-md bg-warn-soft px-1.5 text-xs leading-5 font-medium text-warn-ink">
            ×{row.spans.length}
          </span>
        )}
        {threw && <CircleAlert className="ml-1.5 size-4 shrink-0 text-critical-ink" aria-hidden />}
        <span className="ml-auto shrink-0 px-2 text-xs text-muted-foreground max-sm:hidden">
          {[service, !plain && span.layer].filter(Boolean).join(' · ')}
        </span>
      </div>
      <div className="relative overflow-hidden max-sm:col-span-2 max-sm:row-start-2 max-sm:mx-2 max-sm:mb-1.5 max-sm:h-3.5">
        <Bar
          layer={span.layer}
          plain={plain}
          domain={domain}
          start={start}
          end={end}
          pieces={repeat ? row.spans : undefined}
          // Spans with children are faint bars. The real work is in the innermost spans.
          faded={!repeat && row.hasChildren && open}
          threw={threw}
        />
      </div>
      <span className="self-center pr-2 text-right text-[13px] tabular-nums">{ms(end - start)}</span>
    </m.div>
  )
}

type BarProps = {
  layer: Layer
  plain: boolean
  domain: Domain
  start: number
  end: number
  pieces?: { id: string; start: number; duration: number }[]
  faded: boolean
  threw: boolean
}

function Bar({ layer, plain, domain: [from, to], start, end, pieces, faded, threw }: BarProps) {
  const place = (a: number, b: number) => ({
    left: `${((a - from) / (to - from)) * 100}%`,
    width: `${((b - a) / (to - from)) * 100}%`,
  })
  const color = plain ? 'var(--bar)' : LAYERS[layer].color
  const outline = threw ? '2px var(--critical)' : faded && `1px ${color}`
  const style = {
    background: faded ? `color-mix(in oklab, ${color} 30%, transparent)` : color,
    boxShadow: outline ? `inset 0 0 0 ${outline}` : undefined,
  }
  const shape = 'absolute top-1/2 h-3.5 min-w-[3px] -translate-y-1/2 rounded-[3px]'
  if (pieces)
    return pieces.map((p) => (
      <span
        key={p.id}
        className={cn(shape, 'border-r border-background')}
        style={{ ...style, ...place(p.start, p.start + p.duration) }}
      />
    ))
  return (
    <span
      className={cn(shape, 'transition-[background-color,box-shadow] duration-300')}
      style={{ ...style, ...place(start, end) }}
    />
  )
}
