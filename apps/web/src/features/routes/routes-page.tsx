import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import type { RouteStats } from '@vitthas/contracts'
import { cn } from 'cn'
import { Route as RouteIcon } from 'lucide-react'
import { RouteName, ServiceTag } from '~/components/badges'
import { SparkLine } from '~/components/charts/spark'
import { LayerBar, LayerLegend } from '~/components/layers'
import { PageHeader, Panel } from '~/components/page'
import { SearchInput } from '~/components/search-input'
import { SortHeader } from '~/components/sort-header'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { count, int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import type { RoutesSearch } from '~/lib/search'

const pageRoute = getRouteApi('/_app/routes/')

/** Above 4%, users start to notice. */
const ERROR_NOTABLE = 0.04

export function RoutesPage() {
  const scope = useScope()
  const { q = '', sort = 'p95' } = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.routes(scope))
  if (!data) return <PageSkeleton />

  const update = (patch: RoutesSearch) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false })
  const needle = q.trim().toLowerCase()
  const rows = data
    .filter((r) => `${r.method} ${r.path} ${r.service}`.toLowerCase().includes(needle))
    .sort((a, b) => b[sort] - a[sort])
  const header = (key: typeof sort, label: string, className?: string) => (
    <SortHeader
      label={label}
      active={sort === key}
      onSort={() => update({ sort: key })}
      className={className}
    />
  )
  return (
    <>
      <PageHeader
        title="Routes"
        note="Routes are named as in your code, not by the values in the URL."
        actions={
          <SearchInput
            label="Filter routes"
            placeholder="Filter by name or service"
            className="w-64"
            value={q}
            onChange={(next) => update({ q: next || undefined })}
          />
        }
      />
      <p aria-live="polite" className="mb-2 text-[13px] text-muted-foreground tabular-nums">
        {count(rows.length, 'route')}
      </p>
      {rows.length === 0 ? (
        <EmptyState
          icon={RouteIcon}
          title={needle ? 'No routes match this filter' : 'No requests in this period'}
        />
      ) : (
        <Stale active={isPlaceholderData}>
          <Panel>
            <Table className="[&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Route</TableHead>
                  <TableHead className="max-lg:hidden">p95 trend</TableHead>
                  {header('count', 'Requests', 'max-md:hidden')}
                  {header('p50', 'p50', 'max-md:hidden')}
                  {header('p95', 'p95')}
                  {header('errorRate', 'Failed')}
                  <TableHead className="w-[28%] pl-6 max-lg:hidden">Average time by layer</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <Row key={r.id} route={r} />
                ))}
              </TableBody>
            </Table>
          </Panel>
          <div className="mt-4 max-lg:hidden">
            <LayerLegend />
          </div>
        </Stale>
      )}
    </>
  )
}

function Row({ route: r }: { route: RouteStats }) {
  return (
    <TableRow className="relative tabular-nums hover:bg-muted/60">
      <TableCell className="py-2.5">
        <Link to="/routes/$routeId" params={{ routeId: r.id }} className="row-link">
          <RouteName method={r.method} path={r.path} />
        </Link>
        <p className="text-[13px] text-muted-foreground">
          <ServiceTag service={r.service} />
        </p>
      </TableCell>
      <TableCell className="max-lg:hidden">
        <SparkLine values={r.trend} label={`p95 trend for ${r.path}`} />
      </TableCell>
      <TableCell className="text-right max-md:hidden">{int(r.count)}</TableCell>
      <TableCell className="text-right max-md:hidden">{ms(r.p50)}</TableCell>
      <TableCell className="text-right font-medium">{ms(r.p95)}</TableCell>
      <TableCell className={cn('text-right', r.errorRate > ERROR_NOTABLE && 'font-medium text-critical-ink')}>
        {percent(r.errorRate)}
      </TableCell>
      <TableCell className="pl-6 max-lg:hidden">
        {/* Above the row's click area, so the numbers can be hovered and a click still goes to the same page */}
        <Link to="/routes/$routeId" params={{ routeId: r.id }} tabIndex={-1} className="relative block">
          <LayerBar layers={r.layers} />
        </Link>
      </TableCell>
    </TableRow>
  )
}
