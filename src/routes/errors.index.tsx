import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Spark } from '~/components/charts'
import { LayerTag } from '~/components/layers'
import { Badge, Card, Empty, Loading, PageHead, RouteName, ROW, ScopeBar, Segmented, TableWrap } from '~/components/common'
import { ago, int } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ErrorsSearchSchema, type ErrorStatus } from '~/schemas'
import { currentScope, useScope } from '~/stores/ui'

export const Route = createFileRoute('/errors/')({
  validateSearch: ErrorsSearchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.errors(currentScope().service)),
  head: () => ({ meta: [{ title: 'ข้อผิดพลาด | Vitthas' }] }),
  component: Errors,
})

const STATUS_LABEL: Record<ErrorStatus, string> = { open: 'ยังไม่แก้', resolved: 'แก้แล้ว', ignored: 'ไม่สนใจ' }

function Errors() {
  const { status = 'open' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.errors(useScope().service))
  const rows = data?.filter((e) => e.status === status)
  return (
    <>
      <PageHead title="ข้อผิดพลาด" note="ข้อผิดพลาดที่มีสาเหตุเดียวกันถูกรวมเป็นกลุ่มเดียวด้วย fingerprint จากข้อมูล 24 ชั่วโมงล่าสุด"><ScopeBar range={false} /></PageHead>
      <Card>
        <div className="px-4 py-3">
          <Segmented label="สถานะ" value={status} onChange={(v) => navigate({ search: { status: v === 'open' ? undefined : v } })}
            options={(['open', 'resolved', 'ignored'] as const).map((v) => ({ value: v, label: `${STATUS_LABEL[v]} ${data?.filter((e) => e.status === v).length ?? ''}` }))} />
        </div>
        {!rows ? <Loading /> : rows.length === 0 ? <Empty title={`ไม่มีข้อผิดพลาดในสถานะ "${STATUS_LABEL[status]}"`} /> : (
          <TableWrap stale={isPlaceholderData}>
            <thead><tr><th>ข้อผิดพลาด</th><th>เกิดที่</th><th>Route</th><th>24 ชม.</th><th className="text-right">จำนวน</th><th>ล่าสุด</th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.fingerprint} className={ROW}>
                  <td>
                    <Link to="/errors/$fingerprint" params={{ fingerprint: e.fingerprint }} className="row-link font-medium">{e.type}</Link>{' '}
                    {e.suspectDeploy && <Badge tone="critical">ใหม่หลัง {e.suspectDeploy.version}</Badge>}
                    <p className="text-muted-foreground max-w-[52ch] truncate font-mono text-xs">{e.message}</p>
                  </td>
                  <td><LayerTag layer={e.layer} /><p className="text-muted-foreground max-w-56 truncate font-mono text-xs">{e.thrownIn}</p></td>
                  <td className="whitespace-nowrap"><RouteName method={e.method} path={e.path} /></td>
                  <td><Spark values={e.trend} label={`แนวโน้มของ ${e.type}`} /></td>
                  <td className="text-right tabular-nums">{int(e.count)}</td>
                  <td className="whitespace-nowrap">{ago(e.lastSeen)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </>
  )
}
