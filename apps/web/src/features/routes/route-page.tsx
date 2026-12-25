import { useQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import { CircleCheck } from 'lucide-react'
import { RouteName, ServiceTag } from '~/components/badges'
import { RequestChart } from '~/components/charts/request-chart'
import { LayerBar, LayerLegend } from '~/components/layers'
import { BackLink, PageHeader, Section, TextLink } from '~/components/page'
import { StatRow } from '~/components/stat-row'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { TraceList } from '~/components/trace-list'
import { ms } from '~/lib/format'
import { totalOf } from '~/lib/layers'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'

export function RoutePage() {
  const scope = useScope()
  const { routeId } = useParams({ from: '/_app/routes/$routeId' })
  const { data, isPlaceholderData } = useQuery(queries.route(scope.project, routeId, scope.range))
  if (!data) return <PageSkeleton />
  const { route, slowest, failed } = data
  return (
    <Stale active={isPlaceholderData}>
      <PageHeader
        back={<BackLink to="/routes">Routes</BackLink>}
        title={
          <RouteName method={route.method} path={route.path} className="text-[1.5rem] whitespace-normal" />
        }
        note={<ServiceTag service={route.service} />}
      />
      <StatRow now={route} />
      <div className="mt-8">
        <RequestChart
          title="คำขอของ route นี้"
          scope={{ ...scope, service: 'all' }}
          filter={{ route: route.id }}
          focusRoute={route.id}
          height={360}
        />
      </div>
      <Section
        className="mt-10"
        title="เวลาหมดไปกับชั้นไหน"
        note={`เฉลี่ย ${ms(totalOf(route.layers))} ต่อคำขอ รวมทุกบริการที่คำขอผ่าน`}
      >
        <LayerBar layers={route.layers} className="h-6 rounded-lg" />
        <div className="mt-2">
          <LayerLegend />
        </div>
      </Section>
      <div className="mt-12 grid gap-x-10 gap-y-12 xl:grid-cols-2">
        <Section
          title="ช้าที่สุด"
          actions={
            <TextLink to="/requests" search={{ route: route.id, sort: 'slow', service: undefined }}>
              ดูทั้งหมด
            </TextLink>
          }
        >
          <TraceList traces={slowest} hideRoute />
        </Section>
        <Section
          title="ล้มเหลวล่าสุด"
          actions={
            failed.length > 0 && (
              <TextLink to="/requests" search={{ route: route.id, status: 'error', service: undefined }}>
                ดูทั้งหมด
              </TextLink>
            )
          }
        >
          {failed.length ? (
            <TraceList traces={failed} hideRoute />
          ) : (
            <EmptyState icon={CircleCheck} title="ไม่มีคำขอที่ล้มเหลวในช่วงนี้" />
          )}
        </Section>
      </div>
    </Stale>
  )
}
