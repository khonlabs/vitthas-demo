import { useQuery } from '@tanstack/react-query'
import type { Insight } from '@vitthas/contracts'
import { Fragment, useState } from 'react'
import { RequestChart } from '~/components/charts/request-chart'
import { PageHeader, TextLink } from '~/components/page'
import { byImpact, describeChange } from '~/components/route-change'
import { StatRow } from '~/components/stat-row'
import { PageSkeleton, Stale } from '~/components/states'
import { int, RANGE_LABELS, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { InsightList, insightKey } from './insight-list'
import { NextSteps } from './next-steps'
import { OpenIssues } from './open-issues'
import { ServiceLayers } from './service-layers'

export function OverviewPage() {
  const scope = useScope()
  const { data, isPlaceholderData } = useQuery(queries.overview(scope))
  const { data: insights } = useQuery({
    ...queries.insights(scope),
    select: (items) => items.toSorted((a, b) => byImpact(a.route, b.route)),
    throwOnError: false,
  })
  const [picked, setPicked] = useState<string>()
  if (!data) return <PageSkeleton />
  const focused = insights?.find((i) => insightKey(i) === picked) ?? insights?.[0]
  return (
    <Stale active={isPlaceholderData}>
      <Headline insights={insights} count={data.stats.count} />
      <StatRow now={data.stats} before={data.previous} />
      <div className={focused ? 'mt-8 grid gap-x-8 gap-y-8 xl:grid-cols-[minmax(0,1fr)_21rem]' : 'mt-8'}>
        <RequestChart title="ทุกคำขอในช่วงนี้" scope={scope} focusRoute={focused?.route.routeId} height={400} />
        {insights && focused && (
          <InsightList items={insights} focused={focused} onFocus={(i) => setPicked(insightKey(i))} />
        )}
      </div>
      <NextSteps />
      <div className="mt-12 grid gap-x-10 gap-y-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ServiceLayers services={data.services} />
        <OpenIssues scope={scope} />
      </div>
    </Stale>
  )
}

const HEADLINE_MAX = 2

const phrase = ({ route }: Insight) => `${route.method} ${route.path} ${describeChange(route)}`

/** `insights` ไม่มีค่าเมื่อยังไม่รู้ผลการเทียบก่อนและหลัง deploy */
type HeadlineProps = { insights?: Insight[]; count: number }

/** ประโยคเดียวที่ตอบว่าตอนนี้ระบบเป็นอย่างไร */
function Headline({ insights, count }: HeadlineProps) {
  const { project, range } = useScope()
  const { data: alerts } = useQuery({ ...queries.alerts(project), throwOnError: false })
  const firing = alerts?.filter((a) => a.firing).length ?? 0
  const alerting = firing > 0 && <TextLink to="/alerts">กำลังแจ้งเตือนอยู่ {firing} กฎ</TextLink>
  // ยังไม่รู้ว่ามีอะไรแย่ลงหรือไม่ จึงบอกเฉพาะสิ่งที่วัดได้แล้ว
  if (!insights)
    return (
      <PageHeader
        title="ภาพรวม"
        note={
          <>
            {int(count)} คำขอใน {RANGE_LABELS[range]} {alerting}
          </>
        }
      />
    )
  if (insights.length === 0)
    return firing > 0 ? (
      <PageHeader
        title={`กำลังแจ้งเตือนอยู่ ${firing} กฎ`}
        note={
          <>
            ไม่มี route ที่แย่ลงหลัง deploy ใน {RANGE_LABELS[range]} <TextLink to="/alerts">ดูการแจ้งเตือน</TextLink>
          </>
        }
      />
    ) : (
      <PageHeader title="ไม่มี route ที่แย่ลงหลัง deploy" note={`${int(count)} คำขอใน ${RANGE_LABELS[range]}`} />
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
