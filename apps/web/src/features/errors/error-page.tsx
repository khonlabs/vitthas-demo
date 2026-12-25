import { useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import type { ErrorGroup } from '@vitthas/contracts'
import { RouteName, ServiceTag } from '~/components/badges'
import { CountChart } from '~/components/charts/count-chart'
import { Fact, Facts } from '~/components/facts'
import { Origin } from '~/components/origin'
import { BackLink, PageHeader, Panel, Section, TextLink } from '~/components/page'
import { StackTrace } from '~/components/stack-trace'
import { StatusActions, StatusBadge } from '~/components/status-actions'
import { TraceList } from '~/components/trace-list'
import { ExplanationSection } from '~/features/explanation/explanation-section'
import { ago, dateTime, int } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { Grouping } from './grouping'
import { useErrorStatus } from './use-error-status'

export function ErrorPage() {
  const { project } = useScope()
  const { fingerprint } = useParams({ from: '/_app/errors/$fingerprint' })
  const { data } = useSuspenseQuery(queries.error(project, fingerprint))
  const { group, issueId, stack, buckets, bucketMs, traces } = data
  const setStatus = useErrorStatus()
  return (
    <>
      <PageHeader
        back={<BackLink to="/errors">ข้อผิดพลาด</BackLink>}
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {group.type}
            <StatusBadge status={group.status} />
          </span>
        }
        note={<span className="font-mono text-[13px] break-words">{group.message}</span>}
        actions={<StatusActions status={group.status} onChange={(status) => setStatus(group, status)} />}
      />
      <Origin issue={group} />
      <ErrorFacts group={group} />
      {issueId && <ExplanationSection issueId={issueId} className="mt-10" />}
      <Section className="mt-10" title="เกิดขึ้นเมื่อไร">
        <CountChart
          buckets={buckets}
          bucketMs={bucketMs}
          deploys={group.suspectDeploy ? [group.suspectDeploy] : []}
          label={`จำนวนครั้งของ ${group.type} ใน 24 ชั่วโมง`}
        />
      </Section>
      <div className="mt-10 grid items-start gap-x-10 gap-y-12 xl:grid-cols-2">
        <Section title="Stack trace" note={`เกิดที่ ${group.thrownIn} ในชั้น ${group.layer}`}>
          <Panel>
            <StackTrace frames={stack} />
          </Panel>
        </Section>
        <Grouping {...data} />
      </div>
      <Section className="mt-12" title="คำขอล่าสุดที่พบข้อผิดพลาดนี้">
        <TraceList traces={traces} />
      </Section>
    </>
  )
}

const ErrorFacts = ({ group }: { group: ErrorGroup }) => (
  <Facts>
    <Fact label="ใน 24 ชั่วโมงล่าสุด">{int(group.count)} ครั้ง</Fact>
    <Fact label="ล่าสุด">
      <span title={`${dateTime(group.lastSeen)} น.`}>{ago(group.lastSeen)}</span>
    </Fact>
    <Fact label="บริการ">
      <ServiceTag service={group.service} />
    </Fact>
    <Fact label="Route">
      {group.routeId ? (
        <TextLink to="/routes/$routeId" params={{ routeId: group.routeId }}>
          <RouteName method={group.method} path={group.path} />
        </TextLink>
      ) : (
        'เกิดนอกคำขอ'
      )}
    </Fact>
  </Facts>
)
