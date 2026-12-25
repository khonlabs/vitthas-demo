import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { SearchX, X } from 'lucide-react'
import { useRef } from 'react'
import { RequestChart } from '~/components/charts/request-chart'
import type { Region } from '~/components/charts/request-cloud'
import { sortingInUrl } from '~/components/data-table'
import { PageHeader } from '~/components/page'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { TraceTable } from '~/components/trace-table'
import { Button } from '~/components/ui/button'
import { count, int, ms, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import type { RequestsSearch } from '~/lib/search'
import { Filters } from './filters'

const pageRoute = getRouteApi('/_app/requests')

const NO_REGION = { from: undefined, to: undefined, min: undefined, max: undefined }

const regionOf = ({ from, to, min, max }: RequestsSearch): Region | undefined =>
  from === undefined || to === undefined ? undefined : { from, to, min, max }

function describeRegion({ from, to, min, max }: Region) {
  const span = `${time(from)}–${time(to)}`
  if (min !== undefined && max !== undefined) return `${span}, ${ms(min)} to ${ms(max)}`
  if (min !== undefined) return `${span}, slower than ${ms(min)}`
  if (max !== undefined) return `${span}, faster than ${ms(max)}`
  return span
}

export function RequestsPage() {
  const scope = useScope()
  const search = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.requests(scope, search))
  const countRef = useRef<HTMLParagraphElement>(null)
  if (!data) return <PageSkeleton />

  // Changing a filter always starts at the first page
  const update = (patch: RequestsSearch) =>
    navigate({
      search: (prev) => ({ ...prev, page: undefined, ...patch }),
      replace: true,
      resetScroll: false,
    })
  const region = regionOf(search)
  const clearRegion = () => {
    countRef.current?.focus()
    void update(NO_REGION)
  }
  const { total, page, pageSize, items } = data
  return (
    <>
      <PageHeader
        title="Requests"
        note="Drag on the chart to pick a time range and how slow, or click a time in the table view."
      />
      <RequestChart
        title="Response time"
        scope={scope}
        filter={search}
        height={300}
        region={region}
        onSelectRegion={update}
      />
      <Filters search={search} onChange={update} />
      <div className="mb-2 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
        <p ref={countRef} tabIndex={-1} aria-live="polite" className="font-medium tabular-nums outline-none">
          {count(total, 'request')}
        </p>
        {region && (
          <Button variant="secondary" size="sm" className="tabular-nums" onClick={clearRegion}>
            {describeRegion(region)}
            <X aria-hidden />
            <span className="sr-only">Clear the selected area</span>
          </Button>
        )}
      </div>
      {total === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No requests match these filters"
          action={
            <Button
              variant="outline"
              onClick={() => update({ ...NO_REGION, q: undefined, status: undefined, route: undefined })}
            >
              Clear filters
            </Button>
          }
        >
          Try a longer time range or clear the filters. Health checks only show when you pick their route.
        </EmptyState>
      ) : (
        <Stale active={isPlaceholderData}>
          <TraceTable label="Requests" traces={items} sorting={sortingInUrl(search, 'time', update)} />
        </Stale>
      )}
      {total > pageSize && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-4 tabular-nums">
          <span className="text-[13px] text-muted-foreground">
            {int((page - 1) * pageSize + 1)}–{int(Math.min(total, page * pageSize))} of {int(total)}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="lg"
              focusableWhenDisabled
              disabled={page === 1}
              onClick={() => update({ page: page - 1 })}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="lg"
              focusableWhenDisabled
              disabled={page * pageSize >= total}
              onClick={() => update({ page: page + 1 })}
            >
              Next
            </Button>
          </div>
        </nav>
      )}
    </>
  )
}
