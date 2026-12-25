import { useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import type { ErrorGroup } from '@vitthas/contracts'
import { Rocket, RotateCcw } from 'lucide-react'
import { RouteName, ServiceTag, ToneBadge } from '~/components/badges'
import { CountChart } from '~/components/charts/count-chart'
import { BackLink, PageHeader, Panel, Section, TextLink } from '~/components/page'
import { StackTrace } from '~/components/stack-trace'
import { TraceList } from '~/components/trace-list'
import { ago, dateTime, int, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { Grouping } from './grouping'
import { StatusActions } from './status-actions'
import { STATUS_LABEL } from './use-error-status'

export function ErrorPage() {
  const { project } = useScope()
  const { fingerprint } = useParams({ from: '/_app/errors/$fingerprint' })
  const { data } = useSuspenseQuery(queries.error(project, fingerprint))
  const { group, stack, buckets, bucketMs, traces } = data
  return (
    <>
      <PageHeader
        back={<BackLink to="/errors">ข้อผิดพลาด</BackLink>}
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {group.type}
            <ToneBadge
              tone={group.status === 'open' ? 'critical' : group.status === 'resolved' ? 'good' : 'neutral'}
            >
              {STATUS_LABEL[group.status]}
            </ToneBadge>
          </span>
        }
        note={<span className="font-mono text-[13px] break-words">{group.message}</span>}
        actions={<StatusActions group={group} />}
      />
      <Origin group={group} />
      <Facts group={group} />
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

/** ข้อผิดพลาดนี้เริ่มหรือกลับมาเมื่อไร และ deploy ไหนน่าจะเป็นต้นเหตุ */
function Origin({ group }: { group: ErrorGroup }) {
  const { suspectDeploy: deploy, firstSeen, reopenedAt } = group
  if (!deploy && !reopenedAt) return null
  const Icon = deploy ? Rocket : RotateCcw
  return (
    <p className="mb-8 flex items-start gap-3 rounded-xl bg-critical-soft px-4 py-3 text-critical-ink">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {reopenedAt
          ? `เคยแก้แล้วแต่กลับมาเกิดอีกเมื่อ ${dateTime(reopenedAt)} น.`
          : `พบครั้งแรก ${dateTime(firstSeen)} น.`}
        {deploy && (
          <>
            {' '}
            หลัง deploy{' '}
            <TextLink
              to="/deploys/$deployId"
              params={{ deployId: deploy.id }}
              className="text-inherit underline"
            >
              {deploy.service} {deploy.version}
            </TextLink>{' '}
            เวลา {time(deploy.ts)} น.{!reopenedAt && ' และไม่เคยพบก่อนหน้านั้น'}
          </>
        )}
      </span>
    </p>
  )
}

const Facts = ({ group }: { group: ErrorGroup }) => (
  <dl className="grid grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-4">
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
  </dl>
)

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0 border-t-2 border-foreground/85 pt-2.5">
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 text-base font-semibold [&_*]:whitespace-normal">{children}</dd>
  </div>
)
