import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Fragment, useState } from 'react'
import { RequestChart } from '~/components/charts/request-chart'
import { PageHeader, TextLink } from '~/components/page'
import { describeChange } from '~/components/route-change'
import { StatRow } from '~/components/stat-row'
import { PageSkeleton, Stale } from '~/components/states'
import { time } from '~/lib/format'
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

const phrase = ({ route }: Insight) => `${route.method} ${route.path} ${describeChange(route)}`

/** ประโยคเดียวที่ตอบว่าตอนนี้ระบบเป็นอย่างไร */
function Headline({ insights }: { insights: Insight[] }) {
  const { project } = useScope()
  const { data: alerts } = useSuspenseQuery(queries.alerts(project))
  const firing = alerts.filter((a) => a.firing).length
  const alerting = firing > 0 && <TextLink to="/alerts">กำลังแจ้งเตือนอยู่ {firing} กฎ</TextLink>
  if (insights.length === 0)
    return firing > 0 ? (
      <PageHeader
        title={`กำลังแจ้งเตือนอยู่ ${firing} กฎ`}
        note={
          <>
            ไม่พบว่าเกิดจาก deploy <TextLink to="/alerts">ดูการแจ้งเตือน</TextLink>
          </>
        }
      />
    ) : (
      <PageHeader title="ทุก route เป็นปกติ" note="ไม่มี route ที่แย่ลงหลัง deploy ใน 24 ชั่วโมงล่าสุด" />
    )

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
