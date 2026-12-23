import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { Route as RouteIcon, Search } from 'lucide-react'
import { RouteName, ServiceTag } from '~/components/badges'
import { SparkLine } from '~/components/charts/spark'
import { LayerBar, LayerLegend } from '~/components/layers'
import { PageHeader } from '~/components/page'
import { SortHeader } from '~/components/sort-header'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { InputGroup, InputGroupAddon, InputGroupInput } from '~/components/ui/input-group'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import type { RouteStats, RoutesSearch } from '~/schemas'

const pageRoute = getRouteApi('/routes/')

/** เกิน 4% ถือว่าผู้ใช้เริ่มรู้สึก */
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
        note="ชื่อ route เป็นรูปแบบเดียวกับที่เขียนในโค้ด ไม่แตกตามค่าใน URL"
        actions={
          <InputGroup className="h-9 w-64">
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="กรอง route"
              placeholder="กรองตามชื่อหรือบริการ"
              value={q}
              onChange={(e) => update({ q: e.target.value || undefined })}
            />
          </InputGroup>
        }
      />
      {rows.length === 0 ? (
        <EmptyState icon={RouteIcon} title="ไม่พบ route ที่ตรงกับตัวกรอง" />
      ) : (
        <Stale active={isPlaceholderData}>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Route</TableHead>
                <TableHead className="max-lg:hidden">แนวโน้ม p95</TableHead>
                {header('count', 'คำขอ', 'max-md:hidden')}
                {header('p50', 'p50', 'max-md:hidden')}
                {header('p95', 'p95')}
                {header('errorRate', 'ล้มเหลว')}
                <TableHead className="w-[28%] pl-6 max-lg:hidden">เวลาเฉลี่ยแยกตามชั้น</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <Row key={r.id} route={r} />
              ))}
            </TableBody>
          </Table>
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
        <SparkLine values={r.trend} label={`แนวโน้ม p95 ของ ${r.path}`} />
      </TableCell>
      <TableCell className="text-right max-md:hidden">{int(r.count)}</TableCell>
      <TableCell className="text-right max-md:hidden">{ms(r.p50)}</TableCell>
      <TableCell className="text-right font-medium">{ms(r.p95)}</TableCell>
      <TableCell className={cn('text-right', r.errorRate > ERROR_NOTABLE && 'font-medium text-critical-ink')}>
        {percent(r.errorRate)}
      </TableCell>
      <TableCell className="pl-6 max-lg:hidden">
        {/* อยู่เหนือพื้นที่คลิกของแถว จึงชี้ดูตัวเลขได้และกดแล้วยังไปหน้าเดียวกัน */}
        <Link to="/routes/$routeId" params={{ routeId: r.id }} tabIndex={-1} className="relative block">
          <LayerBar layers={r.layers} />
        </Link>
      </TableCell>
    </TableRow>
  )
}
