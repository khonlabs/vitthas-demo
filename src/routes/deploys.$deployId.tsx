import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { LayerLegend, LayerStrip, LAYERS } from '~/components/layers'
import { Badge, Card, CardHead, PageHead, RouteName, ROW, TableWrap } from '~/components/common'
import { dateTime, int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import type { RouteCompare } from '~/schemas'

export const Route = createFileRoute('/deploys/$deployId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(queries.deploy(params.deployId)),
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.deploy.service} ${loaderData?.deploy.version} | Vitthas` }] }),
  component: DeployPage,
})

const VERDICT = {
  slower: { tone: 'critical', label: 'ช้าลง' },
  errors: { tone: 'critical', label: 'ล้มเหลวเพิ่ม' },
  faster: { tone: 'good', label: 'เร็วขึ้น' },
  same: { tone: 'neutral', label: 'ใกล้เคียงเดิม' },
} as const
const ORDER = { errors: 0, slower: 1, faster: 2, same: 3 }

function DeployPage() {
  const { deployId } = Route.useParams()
  const { data } = useSuspenseQuery(queries.deploy(deployId))
  const { deploy: d } = data
  const routes = [...data.routes].sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict])
  return (
    <>
      <PageHead
        back={<Link to="/deploys">Deploy</Link>} title={`${d.service} ${d.previousVersion} → ${d.version}`}
        note={<>{dateTime(d.ts)} น. โดย {d.author} · <span className="font-mono text-xs">{d.commit}</span> {d.message}</>}
      />
      <div className="space-y-4">
        <Card>
          <CardHead title="แต่ละ route เปลี่ยนไปอย่างไร" note={`เทียบข้อมูลไม่เกิน ${data.windowMinutes / 60} ชั่วโมงก่อนและหลัง deploy`}><LayerLegend /></CardHead>
          <TableWrap>
            <thead><tr><th>Route</th><th>ผล</th><th className="w-[40%]">เวลาเฉลี่ยแยกตามชั้น</th><th className="text-right">p95</th><th className="text-right">ล้มเหลว</th><th className="text-right">คำขอ</th></tr></thead>
            <tbody>{routes.map((r) => <CompareRow key={r.routeId} r={r} />)}</tbody>
          </TableWrap>
        </Card>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card>
            <CardHead title="ข้อผิดพลาดที่เพิ่งพบหลัง deploy" />
            {data.newErrors.length === 0 ? <p className="text-muted-foreground px-4 pb-4">ไม่พบข้อผิดพลาดชนิดใหม่</p> : (
              <ul>
                {data.newErrors.map((e) => (
                  <li key={e.fingerprint} className={`${ROW} border-border border-t px-4 py-3`}>
                    <Link to="/errors/$fingerprint" params={{ fingerprint: e.fingerprint }} className="row-link font-medium">{e.type}</Link> <span className="text-muted-foreground">{int(e.count)} ครั้ง</span>
                    <p className="text-muted-foreground font-mono text-xs break-words">{e.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHead title="ไฟล์ที่แก้ใน commit นี้" />
            <ul className="space-y-1 px-4 pb-4 font-mono text-[13px]">{d.filesChanged.map((f) => <li key={f} className="break-all">{f}</li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  )
}

function CompareRow({ r }: { r: RouteCompare }) {
  const sum = (o: RouteCompare['before']) => Object.values(o.layers).reduce((a, b) => a + b, 0)
  const max = Math.max(sum(r.before), sum(r.after))
  const v = VERDICT[r.verdict]
  return (
    <tr className={ROW}>
      <td className="whitespace-nowrap"><Link to="/routes/$routeId" params={{ routeId: r.routeId }} className="row-link"><RouteName method={r.method} path={r.path} /></Link></td>
      <td>
        <Badge tone={v.tone}>{v.label}</Badge>
        {(r.verdict === 'slower' || r.verdict === 'faster') && (
          <p className="text-muted-foreground mt-0.5 text-xs whitespace-nowrap">{LAYERS[r.topLayer].label} {r.topLayerDelta > 0 ? '+' : '−'}{ms(Math.abs(r.topLayerDelta))}</p>
        )}
      </td>
      <td className="min-w-64">
        {(['before', 'after'] as const).map((k) => (
          <div key={k} className="flex items-center gap-3 py-0.5">
            <span className="text-muted-foreground w-8 text-xs">{k === 'before' ? 'ก่อน' : 'หลัง'}</span>
            <LayerStrip layers={r[k].layers} max={max} />
          </div>
        ))}
      </td>
      <Pair a={ms(r.before.p95)} b={ms(r.after.p95)} strong={r.verdict === 'slower' || r.verdict === 'faster'} />
      <Pair a={percent(r.before.errorRate)} b={percent(r.after.errorRate)} strong={r.verdict === 'errors'} />
      <Pair a={int(r.before.count)} b={int(r.after.count)} />
    </tr>
  )
}

const Pair = ({ a, b, strong }: { a: string; b: string; strong?: boolean }) => (
  <td className="text-right whitespace-nowrap tabular-nums">
    <span className="text-muted-foreground block">{a}</span>
    <span className={strong ? 'block font-semibold' : 'block'}>{b}</span>
  </td>
)
