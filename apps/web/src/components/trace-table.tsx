import { Link } from '@tanstack/react-router'
import type { TraceSummary } from '@vitthas/contracts'
import { RouteName, StatusCode, statusLabel } from '~/components/badges'
import { createAppColumnHelper, DataTable, type sortingInUrl, useAppTable } from '~/components/data-table'
import { LayerBar } from '~/components/layers'
import { Panel } from '~/components/page'
import { day, ms, timeSec } from '~/lib/format'

const column = createAppColumnHelper<TraceSummary>()
const when = (t: TraceSummary) => `${day(t.ts)} ${timeSec(t.ts)}`

const status = column.display({
  id: 'status',
  header: 'Status',
  cell: ({ row: { original: t } }) => (
    <Link
      to="/traces/$traceId"
      params={{ traceId: t.id }}
      aria-label={`${t.method} ${t.path}, status ${statusLabel(t)}, took ${ms(t.duration)}, ${when(t)}`}
      className="row-link"
    >
      <StatusCode {...t} />
    </Link>
  ),
})

const route = column.display({
  id: 'route',
  header: 'Route',
  // Takes the room that is left, and cuts off long paths
  meta: { className: 'w-full max-w-0' },
  cell: ({ row: { original: t } }) => (
    <>
      <RouteName method={t.method} path={t.path} className="block truncate" />
      <span className="text-[13px] text-muted-foreground sm:hidden">{when(t)}</span>
    </>
  ),
})

const time = (className?: string) =>
  column.accessor('ts', {
    id: 'time',
    header: 'Time',
    meta: { className },
    cell: ({ row: { original: t } }) => <span className="text-[13px] text-muted-foreground">{when(t)}</span>,
  })

const layers = column.display({
  id: 'layers',
  header: 'Time by layer',
  meta: { className: 'min-w-56 pl-6 max-md:hidden' },
  cell: ({ row: { original: t } }) => (
    // Above the row's click area, so the times can be hovered
    <div className="relative">
      <LayerBar layers={t.layers} />
    </div>
  ),
})

const duration = column.accessor('duration', {
  header: 'Duration',
  meta: { align: 'right' },
  cell: (cell) => <span className="font-medium">{ms(cell.getValue())}</span>,
})

/** On a phone the time moves below the route, so the path has room. */
const COLUMNS = column.columns([status, route, time('max-sm:hidden'), layers, duration])
const COLUMNS_OF_ONE_ROUTE = column.columns([status, time(), layers, duration])

type TraceTableProps = {
  label: string
  traces: TraceSummary[]
  /** Leaves out the route when the whole table is about one route. */
  hideRoute?: boolean
  /** The server sorts, because it has more requests than this page. Without this, the order can't change. */
  sorting?: ReturnType<typeof sortingInUrl>
}

/** Requests in a table. Click a row to open its trace. The bar shows which layer took the time. */
export function TraceTable({ label, traces, hideRoute, sorting }: TraceTableProps) {
  const table = useAppTable({
    columns: hideRoute ? COLUMNS_OF_ONE_ROUTE : COLUMNS,
    data: traces,
    // A route called several times in one trace has several rows
    getRowId: (t) => `${t.id} ${t.ts} ${t.duration}`,
    manualSorting: true,
    enableSorting: sorting !== undefined,
    state: { sorting: sorting?.sorting ?? [] },
    onSortingChange: sorting?.onSortingChange,
  })
  return (
    <Panel>
      <DataTable table={table} label={label} />
    </Panel>
  )
}
