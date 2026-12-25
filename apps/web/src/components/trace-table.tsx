import { Link } from '@tanstack/react-router'
import type { TraceSummary } from '@vitthas/contracts'
import { RouteName, StatusCode, statusLabel } from '~/components/badges'
import { createAppColumnHelper, DataTable, type sortingInUrl, useAppTable } from '~/components/data-table'
import { LayerBar } from '~/components/layers'
import { Panel } from '~/components/page'
import { day, ms, timeSec } from '~/lib/format'

const column = createAppColumnHelper<TraceSummary>()
const COLUMNS = column.columns([
  column.display({
    id: 'status',
    header: 'Status',
    cell: ({ row: { original: t } }) => (
      <Link
        to="/traces/$traceId"
        params={{ traceId: t.id }}
        aria-label={`${t.method} ${t.path}, status ${statusLabel(t)}, took ${ms(t.duration)}, ${day(t.ts)} ${timeSec(t.ts)}`}
        className="row-link"
      >
        <StatusCode {...t} />
      </Link>
    ),
  }),
  column.display({
    id: 'route',
    header: 'Route',
    // Takes the room that is left, and cuts off long paths
    meta: { className: 'w-full max-w-0' },
    cell: ({ row: { original: t } }) => (
      <RouteName method={t.method} path={t.path} className="block truncate" />
    ),
  }),
  column.accessor('ts', {
    id: 'time',
    header: 'Time',
    cell: ({ row: { original: t } }) => (
      <span className="text-[13px] text-muted-foreground">
        <span className="max-sm:hidden">{day(t.ts)} </span>
        {timeSec(t.ts)}
      </span>
    ),
  }),
  column.display({
    id: 'layers',
    header: 'Time by layer',
    meta: { className: 'min-w-56 pl-6 max-md:hidden' },
    cell: ({ row: { original: t } }) => (
      // Above the row's click area, so the times can be hovered
      <div className="relative">
        <LayerBar layers={t.layers} />
      </div>
    ),
  }),
  column.accessor('duration', {
    header: 'Duration',
    meta: { align: 'right' },
    cell: (cell) => <span className="font-medium">{ms(cell.getValue())}</span>,
  }),
])
const COLUMNS_OF_ONE_ROUTE = COLUMNS.filter(({ id }) => id !== 'route')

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
