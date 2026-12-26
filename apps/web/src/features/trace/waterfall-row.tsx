import type { Layer } from '@vitthas/contracts'
import { cn } from 'cn'
import { ChevronRight, CircleAlert } from 'lucide-react'
import { LayerIcon } from '~/components/layers'
import { ms } from '~/lib/format'
import { LAYERS } from '~/lib/layers'
import type { Row } from '~/lib/span-tree'

/** On narrow screens the name goes above the time bar, so both get the full width. */
export const ROW_GRID =
  'grid grid-cols-[minmax(0,1fr)_4.25rem] sm:grid-cols-[minmax(0,46%)_minmax(0,1fr)_4.25rem]'

/** The span this row is about. A group of repeated queries uses its first one. */
export const spanOf = (row: Row) => (row.kind === 'span' ? row.span : row.spans[0])

type WaterfallRowProps = {
  row: Row
  id: string
  /** The place among all rows, from 0. */
  index: number
  count: number
  plain: boolean
  open: boolean
  selected: boolean
  dimmed: boolean
  /** The service name, shown only on the first row of each service. */
  service?: string
}

/** Knows nothing about the zoom or the handlers, so moving through a long trace leaves most rows alone. */
export function WaterfallRow(props: WaterfallRowProps) {
  const { row, id, index, count, plain, open, selected, dimmed, service } = props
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
    <div
      id={id}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-expanded={expandable ? open : undefined}
      aria-selected={selected}
      aria-posinset={index + 1}
      aria-setsize={count}
      aria-label={label}
      data-row={row.key}
      style={{ transform: `translateY(calc(var(--row) * ${index}))` }}
      className={cn(
        ROW_GRID,
        // Rows below a folded one slide to their new place, and new rows fade in
        'absolute inset-x-0 top-0 h-(--row) cursor-pointer overflow-hidden transition-[transform,opacity,background-color] duration-300 ease-out outline-none select-none motion-reduce:transition-none starting:opacity-0',
        selected ? 'bg-accent' : 'hover:bg-muted/70',
        dimmed && 'opacity-30',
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
            className="grid size-6 shrink-0 place-items-center text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          >
            <ChevronRight className={cn('size-3.5 transition-transform duration-200', open && 'rotate-90')} />
          </span>
        ) : (
          <span className="w-6 shrink-0" />
        )}
        {!plain && <LayerIcon layer={span.layer} className="mr-2 text-muted-foreground" />}
        <span title={span.name} className="truncate font-mono text-xs">
          {span.name}
        </span>
        {repeat && (
          <span className="ml-2 shrink-0 bg-warn-soft px-2 text-xs leading-5 font-medium text-warn-ink">
            ×{row.spans.length}
          </span>
        )}
        {threw && <CircleAlert className="ml-1.5 size-4 shrink-0 text-critical-ink" aria-hidden />}
        <span className="ml-auto shrink-0 px-2 text-xs text-muted-foreground max-sm:hidden">
          {/* The icon already tells the layer, so a step that enters a service has room for its own name */}
          {service || (!plain && span.layer)}
        </span>
      </div>
      <div className="relative overflow-hidden max-sm:col-span-2 max-sm:row-start-2 max-sm:mx-2 max-sm:mb-1.5 max-sm:h-3.5">
        <Bar
          layer={span.layer}
          plain={plain}
          start={start}
          end={end}
          pieces={repeat ? row.spans : undefined}
          // Spans with children are hollow bars. The real work is in the innermost spans.
          hollow={!repeat && row.hasChildren && open}
          threw={threw}
        />
      </div>
      <span className="self-center pr-2 text-right text-xs tabular-nums">{ms(end - start)}</span>
    </div>
  )
}

type BarProps = {
  layer: Layer
  plain: boolean
  start: number
  end: number
  pieces?: { id: string; start: number; duration: number }[]
  hollow: boolean
  threw: boolean
}

/** `--from` and `--span` are the visible part of the request, set once on the whole tree. */
const place = (start: number, end: number) => ({
  left: `calc((${start} - var(--from)) / var(--span) * 100%)`,
  width: `calc(${end - start} / var(--span) * 100%)`,
})

function Bar({ layer, plain, start, end, pieces, hollow, threw }: BarProps) {
  const outline = threw ? '2px var(--critical)' : hollow && '1px var(--dot)'
  const style = {
    background: hollow ? 'var(--muted)' : plain ? 'var(--bar)' : LAYERS[layer].fill,
    boxShadow: outline ? `inset 0 0 0 ${outline}` : undefined,
  }
  const shape = 'absolute top-1/2 h-3.5 min-w-[3px] -translate-y-1/2'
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
