import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { Bucket, RequestFilter } from '@vitthas/contracts'
import { ChartScatter, Table2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { createAppColumnHelper, DataTable, useAppTable } from '~/components/data-table'
import { Button } from '~/components/ui/button'
import { Skeleton } from '~/components/ui/skeleton'
import { int, ms, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { scopeSearch } from '~/lib/scope'
import type { Scope } from '~/lib/search'
import { type Region, RequestCloud } from './request-cloud'

type RequestChartProps = {
  scope: Scope
  title: ReactNode
  filter?: RequestFilter
  focusRoute?: string
  region?: Region
  /** By default this opens the requests page with the selected area. */
  onSelectRegion?: (region: Region) => void
  height?: number
}

/** The request chart with its heading and table view. */
export function RequestChart({
  scope,
  filter,
  title,
  height = 330,
  onSelectRegion,
  ...cloud
}: RequestChartProps) {
  const [asTable, setAsTable] = useState(false)
  const navigate = useNavigate()
  const timeline = useQuery(queries.timeline(scope, filter))
  // Thousands of points, so they stay out of the loader and are not embedded in the HTML
  const points = useQuery(queries.points(scope, filter))
  const openRegion = (region: Region) =>
    navigate({ to: '/requests', search: { ...region, ...filter, service: scopeSearch(scope).service } })
  const selectRegion = onSelectRegion ?? openRegion
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4">
      <div className="mb-2 flex items-start justify-between gap-x-4">
        <div className="min-w-0">
          <h2 className="text-base leading-snug font-semibold">{title}</h2>
          <p className="text-[13px] text-muted-foreground">
            Each dot is one request.
            <Key color="var(--critical)">Failed</Key>
            <span className="ml-3 max-sm:hidden pointer-coarse:hidden">
              Click a dot to open its trace, or drag to select the requests in an area.
            </span>
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => setAsTable(!asTable)}
        >
          {asTable ? <ChartScatter aria-hidden /> : <Table2 aria-hidden />}
          {asTable ? 'Show chart' : 'Show table'}
        </Button>
      </div>
      {!timeline.data ? (
        <Skeleton className="w-full rounded-xl" style={{ height }} />
      ) : asTable ? (
        <BucketTable
          buckets={timeline.data.buckets}
          bucketMs={timeline.data.bucketMs}
          height={height}
          onSelect={selectRegion}
        />
      ) : (
        <RequestCloud
          {...timeline.data}
          {...cloud}
          points={points.data}
          height={height}
          onSelectRegion={selectRegion}
        />
      )}
    </section>
  )
}

const Key = ({ color, children }: { color: string; children: ReactNode }) => (
  <span className="ml-3 inline-flex items-center gap-1.5">
    <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />
    {children}
  </span>
)

type BucketTableProps = {
  buckets: Bucket[]
  bucketMs: number
  height: number
  onSelect: (region: Region) => void
}

const column = createAppColumnHelper<Bucket>()

/** A time without requests has no latency. It stays at the end in both directions. */
const latency = (id: 'p50' | 'p95') =>
  column.accessor((bucket) => bucket[id] ?? undefined, {
    id,
    header: id,
    sortUndefined: 'last',
    meta: { align: 'right' },
    cell: (cell) => {
      const value = cell.getValue()
      return value === undefined ? 'No data' : ms(value)
    },
  })

/** The same data as the chart, so a time range can be picked without dragging. */
function BucketTable({ buckets, bucketMs, height, onSelect }: BucketTableProps) {
  const columns = column.columns([
    column.accessor('ts', {
      header: 'Time',
      cell: (cell) => {
        const from = cell.getValue()
        const to = from + bucketMs
        return (
          <Button variant="link" className="h-auto p-0" onClick={() => onSelect({ from, to })}>
            {time(from)}–{time(to)}
          </Button>
        )
      },
    }),
    column.accessor('count', {
      header: 'Requests',
      meta: { align: 'right' },
      cell: (cell) => int(cell.getValue()),
    }),
    column.accessor('errors', {
      header: 'Failed',
      meta: { align: 'right' },
      cell: (cell) => int(cell.getValue()),
    }),
    latency('p50'),
    latency('p95'),
  ])
  const table = useAppTable({
    columns,
    data: buckets,
    getRowId: ({ ts }) => `${ts}`,
    initialState: { sorting: [{ id: 'ts', desc: true }] },
    enableSortingRemoval: false,
  })
  return (
    <div className="overflow-hidden rounded-lg border">
      <DataTable table={table} label="Requests over time" height={height} />
    </div>
  )
}
