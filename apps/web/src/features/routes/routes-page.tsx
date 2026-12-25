import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import type { RouteStats } from '@vitthas/contracts'
import { cn } from 'cn'
import { Route as RouteIcon } from 'lucide-react'
import { RouteName, ServiceTag } from '~/components/badges'
import { SparkLine } from '~/components/charts/spark'
import { createAppColumnHelper, DataTable, sortingInUrl, useAppTable } from '~/components/data-table'
import { LayerBar, LayerLegend } from '~/components/layers'
import { PageHeader, Panel, TextLink } from '~/components/page'
import { SearchInput } from '~/components/search-input'
import { Segmented } from '~/components/segmented'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { count, int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import type { RoutesSearch } from '~/lib/search'

const pageRoute = getRouteApi('/_app/routes/')

/** Above 4%, users start to notice. */
const ERROR_NOTABLE = 0.04

const column = createAppColumnHelper<RouteStats>()
const COLUMNS = column.columns([
  column.accessor((route) => `${route.method} ${route.path} ${route.service}`, {
    id: 'route',
    header: 'Route',
    enableSorting: false,
    filterFn: 'includesString',
    cell: ({ row: { original: route } }) => (
      <div className="py-0.5">
        <Link to="/routes/$routeId" params={{ routeId: route.id }} className="row-link">
          <RouteName method={route.method} path={route.path} />
        </Link>
        <p className="text-[13px] text-muted-foreground">
          <ServiceTag service={route.service} />
        </p>
      </div>
    ),
  }),
  column.display({
    id: 'trend',
    header: 'p95 trend',
    meta: { className: 'max-lg:hidden' },
    cell: ({ row: { original: route } }) => (
      <SparkLine values={route.trend} label={`p95 trend for ${route.path}`} />
    ),
  }),
  column.accessor('count', {
    header: 'Requests',
    meta: { align: 'right', className: 'max-md:hidden' },
    cell: (cell) => int(cell.getValue()),
  }),
  column.accessor('p50', {
    header: 'p50',
    meta: { align: 'right', className: 'max-md:hidden' },
    cell: (cell) => ms(cell.getValue()),
  }),
  column.accessor('p95', {
    header: 'p95',
    meta: { align: 'right' },
    cell: (cell) => <span className="font-medium">{ms(cell.getValue())}</span>,
  }),
  column.accessor('errorRate', {
    header: 'Failed',
    // The last column on small screens
    meta: { align: 'right', className: 'max-lg:pr-4' },
    cell: (cell) => (
      <span className={cn(cell.getValue() > ERROR_NOTABLE && 'font-medium text-critical-ink')}>
        {percent(cell.getValue())}
      </span>
    ),
  }),
  column.display({
    id: 'layers',
    header: 'Average time by layer',
    meta: { className: 'w-[28%] pl-6 max-lg:hidden' },
    cell: ({ row: { original: route } }) => (
      // Above the row's click area, so the numbers can be hovered and a click still goes to the same page
      <Link to="/routes/$routeId" params={{ routeId: route.id }} tabIndex={-1} className="relative block">
        <LayerBar layers={route.layers} />
      </Link>
    ),
  }),
])

/** Health checks are called the most and would push real routes down, so they have their own list. */
const splitRoutes = (routes: RouteStats[]) => ({
  routes: routes.filter(({ healthCheck }) => !healthCheck),
  healthChecks: routes.filter(({ healthCheck }) => healthCheck),
})

/** The table keeps its rows until it gets a new list, so this has to be the same one every time. */
const NO_ROUTES: RouteStats[] = []

export function RoutesPage() {
  const scope = useScope()
  const search = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
  const { data, isPlaceholderData } = useQuery({ ...queries.routes(scope), select: splitRoutes })
  const show = search.show ?? 'routes'
  const update = (patch: RoutesSearch) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false })
  const { sorting, onSortingChange } = sortingInUrl(search, 'p95', update)
  const q = search.q?.trim() ?? ''
  const table = useAppTable({
    columns: COLUMNS,
    data: data?.[show] ?? NO_ROUTES,
    getRowId: (route) => route.id,
    state: { sorting, columnFilters: [{ id: 'route', value: q }] },
    onSortingChange,
  })
  if (!data) return <PageSkeleton />

  const shown = table.getRowModel().rows.length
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
            value={search.q ?? ''}
            onChange={(next) => update({ q: next || undefined })}
          />
        }
      />
      {(data.healthChecks.length > 0 || show === 'healthChecks') && (
        <Segmented
          label="Show"
          look="tabs"
          className="mb-4"
          value={show}
          onChange={(next) => update({ show: next === 'routes' ? undefined : next })}
          options={[
            { value: 'routes', label: 'Routes' },
            { value: 'healthChecks', label: `Health checks ${data.healthChecks.length}` },
          ]}
        />
      )}
      {show === 'healthChecks' && (
        <p className="mb-4 max-w-[80ch] text-muted-foreground">
          Requests to these routes are kept, but not counted on other pages or by alerts for all routes.{' '}
          <TextLink to="/settings/project" hash="health-checks">
            Choose which paths are health checks
          </TextLink>
        </p>
      )}
      <p aria-live="polite" className="mb-2 text-[13px] text-muted-foreground tabular-nums">
        {count(shown, 'route')}
      </p>
      {shown === 0 ? (
        <EmptyState
          icon={RouteIcon}
          title={
            q
              ? 'No routes match this filter'
              : show === 'healthChecks'
                ? 'No health checks in this period'
                : 'No requests in this period'
          }
        />
      ) : (
        <Stale active={isPlaceholderData}>
          <Panel>
            <DataTable table={table} label="Routes" />
          </Panel>
          <div className="mt-4 max-lg:hidden">
            <LayerLegend />
          </div>
        </Stale>
      )}
    </>
  )
}
