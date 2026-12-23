import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { SearchX, X } from 'lucide-react'
import { RequestChart } from '~/components/charts/request-chart'
import type { Region } from '~/components/charts/request-cloud'
import { PageHeader } from '~/components/page'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { TraceList } from '~/components/trace-list'
import { Button } from '~/components/ui/button'
import { int, ms, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import type { RequestsSearch } from '~/schemas'
import { Filters } from './filters'

const pageRoute = getRouteApi('/requests')

const NO_REGION = { from: undefined, to: undefined, min: undefined, max: undefined }

function regionOf({ from, to, min, max }: RequestsSearch): Region | undefined {
  if (from === undefined || to === undefined || min === undefined || max === undefined) return undefined
  return { from, to, min, max }
}

export function RequestsPage() {
  const scope = useScope()
  const search = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.requests(scope, search))
  if (!data) return <PageSkeleton />

  // เปลี่ยนตัวกรองแล้วเริ่มที่หน้าแรกเสมอ
  const update = (patch: RequestsSearch) =>
    navigate({
      search: (prev) => ({ ...prev, page: undefined, ...patch }),
      replace: true,
      resetScroll: false,
    })
  const region = regionOf(search)
  const { total, page, pageSize, items } = data
  return (
    <>
      <PageHeader title="คำขอ" note="ลากบนกราฟเพื่อเลือกเฉพาะช่วงเวลาและความช้าที่สนใจ" />
      <RequestChart
        title="เวลาตอบสนอง"
        scope={scope}
        routeId={search.route}
        height={300}
        region={region}
        onSelectRegion={update}
      />
      <Filters search={search} onChange={update} />
      <div className="mb-2 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
        <p aria-live="polite" className="font-medium tabular-nums">
          {int(total)} คำขอ
        </p>
        {region && (
          <Button variant="secondary" size="sm" className="tabular-nums" onClick={() => update(NO_REGION)}>
            {time(region.from)}–{time(region.to)} น. ช่วง {ms(region.min)} ถึง {ms(region.max)}
            <X aria-hidden />
            <span className="sr-only">ล้างพื้นที่ที่เลือก</span>
          </Button>
        )}
      </div>
      {total === 0 ? (
        <EmptyState
          icon={SearchX}
          title="ไม่พบคำขอที่ตรงกับตัวกรอง"
          action={
            <Button
              variant="outline"
              onClick={() => update({ ...NO_REGION, q: undefined, status: undefined, route: undefined })}
            >
              ล้างตัวกรอง
            </Button>
          }
        >
          ลองขยายช่วงเวลาหรือล้างตัวกรอง
        </EmptyState>
      ) : (
        <Stale active={isPlaceholderData}>
          <TraceList traces={items} />
        </Stale>
      )}
      {total > pageSize && (
        <nav aria-label="เปลี่ยนหน้า" className="mt-4 flex items-center justify-between gap-4 tabular-nums">
          <span className="text-[13px] text-muted-foreground">
            {int((page - 1) * pageSize + 1)}–{int(Math.min(total, page * pageSize))} จาก {int(total)}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="lg"
              disabled={page === 1}
              onClick={() => update({ page: page - 1 })}
            >
              ก่อนหน้า
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={page * pageSize >= total}
              onClick={() => update({ page: page + 1 })}
            >
              ถัดไป
            </Button>
          </div>
        </nav>
      )}
    </>
  )
}
