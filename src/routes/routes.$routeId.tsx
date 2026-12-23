import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { LatencyChart, VolumeChart } from '~/components/charts'
import { LayerStrip, LAYERS, LayerTag } from '~/components/layers'
import { TraceTable } from '~/components/trace-table'
import { Card, CardHead, Empty, Loading, PageHead, RouteName, ScopeBar, ServiceTag, TextLink } from '~/components/common'
import { int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { LayerSchema } from '~/schemas'
import { currentScope, useScope } from '~/stores/ui'

export const Route = createFileRoute('/routes/$routeId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(queries.route(params.routeId, currentScope().range)),
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.route.method} ${loaderData?.route.path} | Vitthas` }] }),
  component: RoutePage,
})

function RoutePage() {
  const { routeId } = Route.useParams()
  const { range } = useScope()
  const { data } = useQuery(queries.route(routeId, range))
  if (!data) return <Loading rows={10} />
  const { route: r } = data
  const total = Object.values(r.layers).reduce((a, b) => a + b, 0)
  return (
    <>
      <PageHead
        back={<Link to="/routes">Routes</Link>} title={<RouteName method={r.method} path={r.path} />}
        note={<><ServiceTag service={r.service} /> · {int(r.count)} คำขอ · p50 {ms(r.p50)} · p95 {ms(r.p95)} · ล้มเหลว {percent(r.errorRate)}</>}
      >
        <ScopeBar service={false} />
      </PageHead>
      <div className="space-y-4">
        <div className="grid gap-4 xl:grid-cols-2">
          <LatencyChart buckets={data.buckets} bucketMs={data.bucketMs} deploys={data.deploys} />
          <VolumeChart buckets={data.buckets} bucketMs={data.bucketMs} deploys={data.deploys} />
        </div>
        <Card>
          <CardHead title="เวลาเฉลี่ยในแต่ละชั้น" note="นับเฉพาะเวลาที่ชั้นนั้นทำงานเอง ไม่รวมเวลาที่รอชั้นถัดไป" />
          <div className="space-y-3 px-4 pb-4">
            <LayerStrip layers={r.layers} tall />
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
              {LayerSchema.options.filter((l) => r.layers[l] > 0).map((l) => (
                <div key={l} title={LAYERS[l].hint}>
                  <dt><LayerTag layer={l} /></dt>
                  <dd className="tabular-nums"><strong className="font-semibold">{ms(r.layers[l])}</strong> <span className="text-muted-foreground">{percent(r.layers[l] / total)}</span></dd>
                </div>
              ))}
            </dl>
          </div>
        </Card>
        <Card>
          <CardHead title="ช้าที่สุดในช่วงนี้"><TextLink to="/requests" search={{ route: r.id, sort: 'slow' }}>ดูคำขอทั้งหมด</TextLink></CardHead>
          <TraceTable items={data.slowest} showRoute={false} />
        </Card>
        <Card>
          <CardHead title="ล้มเหลวล่าสุด" />
          {data.failed.length ? <TraceTable items={data.failed} showRoute={false} /> : <Empty title="ไม่มีคำขอที่ล้มเหลวในช่วงนี้" />}
        </Card>
      </div>
    </>
  )
}
