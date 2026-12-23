import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Fragment, useState } from 'react'
import { RequestChart } from '~/components/charts/request-chart'
import { PageHeader, TextLink } from '~/components/page'
import { StatRow } from '~/components/stat-row'
import { PageSkeleton, Stale } from '~/components/states'
import { time, times } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import type { Insight } from '~/schemas'
import { InsightList, insightKey } from './insight-list'
import { OpenErrors } from './open-errors'
import { ServiceLayers } from './service-layers'

export function OverviewPage() {
  const scope = useScope()
  const { data, isPlaceholderData } = useQuery(queries.overview(scope))
  const [picked, setPicked] = useState<string>()
  if (!data) return <PageSkeleton />
  const { insights } = data
  const focused = insights.find((i) => insightKey(i) === picked) ?? insights[0]
  return (
    <Stale active={isPlaceholderData}>
      <Headline insights={insights} />
      <StatRow now={data.stats} before={data.previous} />
      <div
        className={
          insights.length > 0 ? 'mt-8 grid gap-x-8 gap-y-8 xl:grid-cols-[minmax(0,1fr)_21rem]' : 'mt-8'
        }
      >
        <RequestChart title="ทุกคำขอในช่วงนี้" scope={scope} focusRoute={focused?.route.routeId} height={400} />
        {focused && (
          <InsightList items={insights} focused={focused} onFocus={(i) => setPicked(insightKey(i))} />
        )}
      </div>
      <div className="mt-12 grid gap-x-10 gap-y-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ServiceLayers services={data.services} />
        <OpenErrors scope={scope} />
      </div>
    </Stale>
  )
}

const HEADLINE_MAX = 2

const phrase = ({ route: r }: Insight) =>
  r.verdict === 'slower'
    ? `${r.method} ${r.path} ช้าลง ${times(r.after.p95 / r.before.p95)}`
    : `${r.method} ${r.path} ล้มเหลวมากขึ้น`

/** ประโยคเดียวที่ตอบว่าตอนนี้ระบบเป็นอย่างไร */
function Headline({ insights }: { insights: Insight[] }) {
  const { project } = useScope()
  const { data: alerts } = useSuspenseQuery(queries.alerts(project))
  const firing = alerts.filter((a) => a.firing).length
  const alerting = firing > 0 && <TextLink to="/alerts">กำลังแจ้งเตือนอยู่ {firing} กฎ</TextLink>
  if (insights.length === 0) return <PageHeader title="ไม่พบ route ที่แย่ลงจาก deploy ในช่วงนี้" note={alerting} />

  const rest = insights.length - HEADLINE_MAX
  const deploys = [...new Map(insights.map((i) => [i.deploy.id, i.deploy])).values()]
  return (
    <PageHeader
      title={
        insights.slice(0, HEADLINE_MAX).map(phrase).join(' และ ') + (rest > 0 ? ` และอีก ${rest} route` : '')
      }
      note={
        <>
          เริ่มหลัง deploy{' '}
          {deploys.map((d, i) => (
            <Fragment key={d.id}>
              {i > 0 && ' และ '}
              <TextLink to="/deploys/$deployId" params={{ deployId: d.id }}>
                {d.service} {d.version}
              </TextLink>{' '}
              เวลา {time(d.ts)} น.
            </Fragment>
          ))}{' '}
          {alerting}
        </>
      }
    />
  )
}
