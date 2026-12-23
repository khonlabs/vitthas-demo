import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowDown } from 'lucide-react'
import { Spark } from '~/components/charts'
import { LayerLegend, LayerStrip } from '~/components/layers'
import { Badge, Card, Empty, Loading, PageHead, RouteName, ROW, ScopeBar, ServiceTag, TableWrap } from '~/components/common'
import { int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { RoutesSearchSchema } from '~/schemas'
import { currentScope, useScope } from '~/stores/ui'

export const Route = createFileRoute('/routes/')({
  validateSearch: RoutesSearchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.routes(currentScope())),
  head: () => ({ meta: [{ title: 'Routes | Vitthas' }] }),
  component: RoutesPage,
})

const COLS = [
  { key: 'count', label: 'คำขอ' },
  { key: 'p50', label: 'p50' },
  { key: 'p95', label: 'p95' },
  { key: 'errorRate', label: 'ล้มเหลว' },
] as const

function RoutesPage() {
  const { q = '', sort = 'p95' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.routes(useScope()))
  const rows = data?.filter((r) => `${r.method} ${r.path}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b[sort] - a[sort])
  return (
    <>
      <PageHead title="Routes" note="ทุก route และงานเบื้องหลังจาก Express, Fastify และ NestJS ในตารางเดียว"><ScopeBar /></PageHead>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <input
            type="search" value={q} placeholder="ค้นหา route เช่น /orders" aria-label="ค้นหา route" className="w-64"
            onChange={(e) => navigate({ search: (s) => ({ ...s, q: e.target.value || undefined }), replace: true })}
          />
          <LayerLegend />
        </div>
        {!rows ? <Loading rows={9} /> : rows.length === 0 ? <Empty title="ไม่พบ route ที่ตรงกับคำค้น">ลองค้นด้วยบางส่วนของ path หรือเปลี่ยนบริการ</Empty> : (
          <TableWrap stale={isPlaceholderData}>
            <thead>
              <tr>
                <th>Route</th><th>บริการ</th>
                {COLS.map((c) => (
                  <th key={c.key} className="text-right" aria-sort={sort === c.key ? 'descending' : undefined}>
                    <button type="button" className={sort === c.key ? 'text-foreground inline-flex items-center gap-1' : 'hover:text-foreground'}
                      onClick={() => navigate({ search: (s) => ({ ...s, sort: c.key }), replace: true })}>
                      {c.label}{sort === c.key && <ArrowDown size={13} aria-hidden />}
                    </button>
                  </th>
                ))}
                <th>แนวโน้ม p95</th><th className="w-[24%]">สัดส่วนเวลาแต่ละชั้น</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={ROW}>
                  <td className="whitespace-nowrap"><Link to="/routes/$routeId" params={{ routeId: r.id }} className="row-link"><RouteName method={r.method} path={r.path} /></Link></td>
                  <td><ServiceTag service={r.service} /></td>
                  <td className="text-right tabular-nums">{int(r.count)}</td>
                  <td className="text-right whitespace-nowrap tabular-nums">{ms(r.p50)}</td>
                  <td className="text-right font-medium whitespace-nowrap tabular-nums">{ms(r.p95)}</td>
                  <td className="text-right tabular-nums">{r.errorRate > 0.03 ? <Badge tone="critical">{percent(r.errorRate)}</Badge> : percent(r.errorRate)}</td>
                  <td><Spark values={r.trend} label={`แนวโน้ม p95 ของ ${r.path}`} /></td>
                  <td className="min-w-44"><LayerStrip layers={r.layers} /></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </>
  )
}
