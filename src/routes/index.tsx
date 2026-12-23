import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { LatencyChart, VolumeChart } from '~/components/charts'
import { LayerLegend, LayerStrip, LAYERS } from '~/components/layers'
import { Badge, Card, CardHead, cx, Empty, Loading, PageHead, RouteName, ROW, ScopeBar, ServiceTag, TableWrap, TextLink } from '~/components/common'
import { ago, int, ms, percent, time, times } from '~/lib/format'
import { queries } from '~/lib/queries'
import type { Insight, Stats } from '~/schemas'
import { currentScope, useScope } from '~/stores/ui'

export const Route = createFileRoute('/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.overview(currentScope())),
  head: () => ({ meta: [{ title: 'ภาพรวม | Vitthas' }] }),
  component: Overview,
})

function Overview() {
  const scope = useScope()
  const { data, isPlaceholderData } = useQuery(queries.overview(scope))
  if (!data) return <Loading rows={10} />
  const maxMean = Math.max(...data.services.map((s) => Object.values(s.layers).reduce((a, b) => a + b, 0)))
  return (
    <>
      <PageHead title="ภาพรวม" note={scope.service === 'all' && 'ตัวเลขรวมและกราฟนับเฉพาะคำขอ HTTP ไม่รวมงานเบื้องหลังของ worker'}><ScopeBar /></PageHead>
      <div className={cx('space-y-4 transition-opacity', isPlaceholderData && 'opacity-60')}>
        {data.insights.length > 0 && <Insights items={data.insights} />}
        <StatRow now={data.stats} before={data.previous} />
        <div className="grid gap-4 xl:grid-cols-2">
          <LatencyChart buckets={data.buckets} bucketMs={data.bucketMs} deploys={data.deploys} />
          <VolumeChart buckets={data.buckets} bucketMs={data.bucketMs} deploys={data.deploys} />
        </div>
        <Card>
          <CardHead title="เวลาหมดไปกับชั้นไหน" note="เวลาเฉลี่ยต่อคำขอ แยกตามชั้นของเฟรมเวิร์ก เทียบกันได้แม้ใช้คนละเฟรมเวิร์ก"><LayerLegend /></CardHead>
          <TableWrap>
            <thead><tr><th>บริการ</th><th>รุ่น</th><th className="w-[45%]">เวลาเฉลี่ยแยกตามชั้น</th><th className="text-right">p95</th><th className="text-right">ล้มเหลว</th><th className="text-right">คำขอ</th></tr></thead>
            <tbody>
              {data.services.map((s) => (
                <tr key={s.service} className="tabular-nums">
                  <td><ServiceTag service={s.service} /></td>
                  <td className="font-mono text-[13px]">{s.version}</td>
                  <td className="min-w-52"><LayerStrip layers={s.layers} max={maxMean} tall /></td>
                  <td className="text-right whitespace-nowrap">{ms(s.p95)}</td>
                  <td className="text-right">{percent(s.errorRate)}</td>
                  <td className="text-right">{int(s.count)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
        <RecentErrors />
      </div>
    </>
  )
}

function Insights({ items }: { items: Insight[] }) {
  const { deploy } = items[0]
  return (
    <Card className="border-l-critical border-l-[3px]">
      <CardHead
        title={`พบ ${items.length} route แย่ลงหลัง deploy ${deploy.service} ${deploy.version} เมื่อ ${time(deploy.ts)} น.`}
        note={<>commit <span className="font-mono">{deploy.commit}</span> โดย {deploy.author}: {deploy.message}</>}
      >
        <TextLink to="/deploys/$deployId" params={{ deployId: deploy.id }}>เทียบก่อนและหลัง</TextLink>
      </CardHead>
      <ul className="border-border mt-1 border-t">
        {items.map(({ route: r, sampleTraceId }) => (
          <li key={r.routeId} className="border-border relative flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 not-first:border-t hover:bg-muted/60">
            <span className="w-40"><RouteName method={r.method} path={r.path} /></span>
            <p className="min-w-60 flex-1">
              {r.verdict === 'slower' ? (
                <>
                  <strong className="font-semibold">p95 ช้าลง {times(r.after.p95 / r.before.p95)}</strong> จาก {ms(r.before.p95)} เป็น {ms(r.after.p95)}
                  <span className="text-muted-foreground"> เวลาที่เพิ่มเกือบทั้งหมดอยู่ในชั้น {LAYERS[r.topLayer].label} (+{ms(r.topLayerDelta)})</span>
                </>
              ) : (
                <>
                  <strong className="font-semibold">ล้มเหลว {percent(r.after.errorRate)}</strong> จากเดิม {percent(r.before.errorRate)}
                  <span className="text-muted-foreground"> มีข้อผิดพลาดชนิดใหม่ที่ไม่เคยพบก่อน deploy นี้</span>
                </>
              )}
            </p>
            <Link to="/traces/$traceId" params={{ traceId: sampleTraceId }} className="row-link text-primary inline-flex items-center gap-1 font-medium">
              ดู trace ตัวอย่าง <ArrowRight size={14} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function StatRow({ now, before }: { now: Stats; before: Stats | null }) {
  const change = (a: number, b: number) => (b ? (a - b) / b : 0)
  const items = [
    { label: 'คำขอทั้งหมด', value: int(now.count), delta: before && change(now.count, before.count), upIsBad: null },
    { label: 'p50', value: ms(now.p50), delta: before && change(now.p50, before.p50), upIsBad: true },
    { label: 'p95', value: ms(now.p95), delta: before && change(now.p95, before.p95), upIsBad: true },
    { label: 'อัตราล้มเหลว', value: percent(now.errorRate), delta: before && change(now.errorRate, before.errorRate), upIsBad: true },
  ]
  return (
    <Card className="grid grid-cols-2 lg:grid-cols-4">
      {items.map((s, i) => (
        <div key={s.label} className={cx('border-border px-4 py-3.5', i % 2 === 1 && 'border-l', i > 1 && 'border-t lg:border-t-0', i === 2 && 'lg:border-l')}>
          <p className="text-muted-foreground text-[13px]">{s.label}</p>
          <p className="text-[26px] leading-tight font-semibold">{s.value}</p>
          <p className="text-muted-foreground mt-0.5 text-[13px]">
            {s.delta === null ? 'ไม่มีช่วงก่อนหน้าให้เทียบ' : (
              <>
                <span className={cx('font-medium', s.upIsBad && Math.abs(s.delta) > 0.05 && (s.delta > 0 ? 'text-critical-ink' : 'text-good-ink'))}>
                  {s.delta >= 0 ? '+' : '−'}{Math.abs(s.delta * 100).toFixed(0)}%
                </span>{' '}เทียบช่วงก่อนหน้า
              </>
            )}
          </p>
        </div>
      ))}
    </Card>
  )
}

function RecentErrors() {
  const { service } = useScope()
  const { data } = useQuery(queries.errors(service))
  const open = data?.filter((e) => e.status === 'open').slice(0, 4)
  return (
    <Card>
      <CardHead title="ข้อผิดพลาดที่ยังไม่แก้"><TextLink to="/errors">ดูทั้งหมด</TextLink></CardHead>
      {!open ? <Loading rows={3} /> : open.length === 0 ? <Empty title="ไม่มีข้อผิดพลาดค้างอยู่" /> : (
        <TableWrap>
          <thead><tr><th>ข้อผิดพลาด</th><th>Route</th><th className="text-right">จำนวน</th><th>ล่าสุด</th></tr></thead>
          <tbody>
            {open.map((e) => (
              <tr key={e.fingerprint} className={ROW}>
                <td>
                  <Link to="/errors/$fingerprint" params={{ fingerprint: e.fingerprint }} className="row-link font-medium">{e.type}</Link>{' '}
                  {e.suspectDeploy && <Badge tone="critical">ใหม่หลัง {e.suspectDeploy.version}</Badge>}
                  <p className="text-muted-foreground max-w-[60ch] truncate font-mono text-xs">{e.message}</p>
                </td>
                <td><RouteName method={e.method} path={e.path} /></td>
                <td className="text-right tabular-nums">{int(e.count)}</td>
                <td className="whitespace-nowrap">{ago(e.lastSeen)}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </Card>
  )
}
