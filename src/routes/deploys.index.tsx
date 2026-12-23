import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Badge, Card, Empty, Loading, PageHead, ROW, ScopeBar, ServiceTag, TableWrap } from '~/components/common'
import { dateTime } from '~/lib/format'
import { queries } from '~/lib/queries'
import type { DeployDetail } from '~/schemas'
import { currentScope, useScope } from '~/stores/ui'

export const Route = createFileRoute('/deploys/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.deploys(currentScope().service)),
  head: () => ({ meta: [{ title: 'Deploy | Vitthas' }] }),
  component: Deploys,
})

function Impact({ d }: { d: DeployDetail }) {
  const n = (v: string) => d.routes.filter((r) => r.verdict === v).length
  const [slow, bad, fast] = [n('slower'), n('errors'), n('faster')]
  if (!slow && !bad && !fast) return <span className="text-muted-foreground">ไม่พบการเปลี่ยนแปลง</span>
  return (
    <span className="flex flex-wrap gap-1.5">
      {slow > 0 && <Badge tone="critical">ช้าลง {slow} route</Badge>}
      {bad > 0 && <Badge tone="critical">ล้มเหลวเพิ่ม {bad} route</Badge>}
      {fast > 0 && <Badge tone="good">เร็วขึ้น {fast} route</Badge>}
    </span>
  )
}

function Deploys() {
  const { data, isPlaceholderData } = useQuery(queries.deploys(useScope().service))
  return (
    <>
      <PageHead title="Deploy" note="เทียบพฤติกรรมของแต่ละ route 2 ชั่วโมงก่อนและหลัง deploy ทุกครั้ง"><ScopeBar range={false} /></PageHead>
      <Card>
        {!data ? <Loading rows={4} /> : data.length === 0 ? <Empty title="ไม่มี deploy ใน 24 ชั่วโมงล่าสุด" /> : (
          <TableWrap stale={isPlaceholderData}>
            <thead><tr><th>เวลา</th><th>บริการ</th><th>รุ่น</th><th>Commit</th><th>ผลที่ตามมา</th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.deploy.id} className={ROW}>
                  <td className="whitespace-nowrap tabular-nums">{dateTime(d.deploy.ts)}</td>
                  <td><ServiceTag service={d.deploy.service} /></td>
                  <td><Link to="/deploys/$deployId" params={{ deployId: d.deploy.id }} className="row-link font-mono text-[13px] font-medium">{d.deploy.version}</Link></td>
                  <td><span className="font-mono text-xs">{d.deploy.commit}</span> <span className="text-muted-foreground">{d.deploy.message}</span></td>
                  <td><Impact d={d} /></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </>
  )
}
