import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type { Insight } from '@vitthas/contracts'
import { Fragment, useState } from 'react'
import { RequestChart } from '~/components/charts/request-chart'
import { PageHeader, TextLink } from '~/components/page'
import { byImpact, describeChange } from '~/components/route-change'
import { StatRow } from '~/components/stat-row'
import { PageSkeleton, Stale } from '~/components/states'
import { count, RANGE_LABELS, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { HealthChecksNote } from './health-checks-note'
import { insightKey, InsightList } from './insight-list'
import { NextSteps } from './next-steps'
import { OpenIssues } from './open-issues'
import { ServiceMap } from './service-map'
import { ServicePanel } from './service-panel'

const pageRoute = getRouteApi('/_app/')

export function OverviewPage() {
  const scope = useScope()
  const { open } = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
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
      <Headline insights={insights} total={data.stats.count} />
      <ServiceMap scope={scope} open={open} />
      <div className="mt-4">
        <StatRow now={data.stats} before={data.previous} />
        <HealthChecksNote {...data.healthChecks} />
      </div>
      <div className={focused ? 'mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]' : 'mt-4'}>
        <RequestChart
          title="Every request in this period"
          scope={scope}
          focusRoute={focused?.route.routeId}
          height={400}
        />
        {insights && focused && (
          <InsightList items={insights} focused={focused} onFocus={(i) => setPicked(insightKey(i))} />
        )}
      </div>
      <NextSteps />
      <OpenIssues scope={scope} />
      <ServicePanel
        scope={scope}
        service={open}
        onClose={() =>
          navigate({ search: (prev) => ({ ...prev, open: undefined }), replace: true, resetScroll: false })
        }
      />
    </Stale>
  )
}

const HEADLINE_MAX = 2

const phrase = ({ route }: Insight) => `${route.method} ${route.path} is ${describeChange(route)}`

/** `insights` is missing while the comparison before and after deploys is still unknown. */
type HeadlineProps = { insights?: Insight[]; total: number }

/** One sentence on how the system is doing right now. */
function Headline({ insights, total }: HeadlineProps) {
  const { project, range } = useScope()
  const period = RANGE_LABELS[range].toLowerCase()
  const { data: alerts } = useQuery({ ...queries.firingAlerts(project), throwOnError: false })
  const firing = alerts?.count ?? 0
  const alerting = firing > 0 && <TextLink to="/alerts">{count(firing, 'alert')} firing</TextLink>
  // It isn't known yet whether anything got worse, so only say what was measured
  if (!insights)
    return (
      <PageHeader
        title="Overview"
        note={
          <>
            {count(total, 'request')} in the {period}. {alerting}
          </>
        }
      />
    )
  if (insights.length === 0)
    return firing > 0 ? (
      <PageHeader
        title={`${count(firing, 'alert')} firing`}
        note={
          <>
            No routes got worse after a deploy in the {period}. <TextLink to="/alerts">See alerts</TextLink>
          </>
        }
      />
    ) : (
      <PageHeader
        title="No routes got worse after a deploy"
        note={`${count(total, 'request')} in the ${period}.`}
      />
    )

  const rest = insights.length - HEADLINE_MAX
  const deploys = [...new Map(insights.map((i) => [i.deploy.id, i.deploy])).values()]
  return (
    <PageHeader
      title={
        insights.slice(0, HEADLINE_MAX).map(phrase).join(' and ') +
        (rest > 0 ? `, and ${count(rest, 'more route')} got worse` : '')
      }
      note={
        <>
          Started after deploying{' '}
          {deploys.map((d, i) => (
            <Fragment key={d.id}>
              {i > 0 && ' and '}
              <TextLink to="/deploys/$deployId" params={{ deployId: d.id }}>
                {d.service} {d.version}
              </TextLink>{' '}
              at {time(d.ts)}
            </Fragment>
          ))}{' '}
          {alerting}
        </>
      }
    />
  )
}
