import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { type Deploy, type Issue, type IssueStatus, IssueStatusSchema } from '@vitthas/contracts'
import { CircleCheck } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { Ago } from '~/components/ago'
import { ServiceTag } from '~/components/badges'
import { IssueLink, KindIcon } from '~/components/issue-link'
import { PageHeader, TextLink } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { StatusToggle } from '~/components/status-actions'
import { count, dateTime } from '~/lib/format'
import { KINDS } from '~/lib/issue-kinds'
import { STATUS_LABEL } from '~/lib/issue-status'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { causeOf } from './cause'
import { useIssueStatus } from './use-issue-status'

const pageRoute = getRouteApi('/_app/issues/')

const EMPTY: Record<IssueStatus, { title: string; note?: string }> = {
  open: {
    title: 'No open issues',
    note: 'Vitthas checks every minute. New errors, slower requests and repeated queries show up here.',
  },
  resolved: { title: 'No resolved issues yet' },
  ignored: { title: 'No ignored issues' },
}

export function IssuesPage() {
  const { project, service } = useScope()
  const { status = 'open' } = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.issues(project, service))
  if (!data) return <PageSkeleton />

  const byStatus = Object.groupBy(data, (issue) => issue.status)
  const open = byStatus.open ?? []
  const shown = byStatus[status] ?? []
  const fromDeploy = open.filter((issue) => issue.suspectDeploy).length
  return (
    <>
      <PageHeader
        title={
          open.length
            ? `${count(open.length, 'open issue')}${fromDeploy ? `, ${fromDeploy} started after a deploy` : ''}`
            : EMPTY.open.title
        }
        note="Everything Vitthas found on its own, grouped by the deploy that probably caused it."
      />
      <Segmented
        label="Status"
        look="tabs"
        value={status}
        onChange={(next) =>
          navigate({
            search: (prev) => ({ ...prev, status: next === 'open' ? undefined : next }),
            replace: true,
            resetScroll: false,
          })
        }
        options={IssueStatusSchema.options.map((value) => ({
          value,
          label: `${STATUS_LABEL[value]} ${byStatus[value]?.length ?? 0}`,
        }))}
      />
      <Stale active={isPlaceholderData} className="mt-6 space-y-10">
        {shown.length === 0 ? (
          <EmptyState icon={CircleCheck} title={EMPTY[status].title}>
            {EMPTY[status].note}
          </EmptyState>
        ) : (
          groupsOf(shown).map(({ deploy, issues }) => (
            <section key={deploy?.id ?? 'none'}>
              <GroupHeading deploy={deploy} />
              <ul className="border-t">
                <AnimatePresence initial={false} mode="popLayout">
                  {issues.map((issue) => (
                    <m.li
                      key={issue.id}
                      layout="position"
                      exit={{ opacity: 0, x: 24 }}
                      transition={{ duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
                      className="relative flex items-start gap-x-4 border-b bg-background px-2 py-3.5 transition-colors hover:bg-muted/60"
                    >
                      <Row issue={issue} />
                    </m.li>
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ))
        )}
      </Stale>
    </>
  )
}

type Group = { deploy: Deploy | null; issues: Issue[] }

/** The latest deploy comes first. Issues without a deploy come last. */
const groupsOf = (issues: Issue[]): Group[] =>
  [...Map.groupBy(issues, (issue) => issue.suspectDeploy?.id).values()]
    .map((members) => ({ deploy: members[0]?.suspectDeploy ?? null, issues: members }))
    .sort((a, b) => (b.deploy?.ts ?? 0) - (a.deploy?.ts ?? 0))

function GroupHeading({ deploy }: { deploy: Deploy | null }) {
  if (!deploy) return <h2 className="mb-3 text-[17px] leading-snug font-bold">Not started by a deploy</h2>
  return (
    <div className="mb-3">
      <h2 className="text-[17px] leading-snug font-bold">
        After{' '}
        <TextLink to="/deploys/$deployId" params={{ deployId: deploy.id }} className="font-bold">
          {deploy.service} {deploy.version}
        </TextLink>
      </h2>
      <p className="text-[13px] break-words text-muted-foreground">
        {dateTime(deploy.ts)} {deploy.message}
      </p>
    </div>
  )
}

function Row({ issue }: { issue: Issue }) {
  const setStatus = useIssueStatus()
  return (
    <>
      <KindIcon kind={issue.kind} />
      <div className="min-w-0 flex-1">
        <IssueLink issue={issue} className="line-clamp-2 text-[15px] font-semibold break-words" />
        <p className="truncate font-mono text-[13px]">{causeOf(issue)}</p>
        <p className="text-[13px] text-muted-foreground">
          {KINDS[issue.kind].label} in <ServiceTag service={issue.service} />, last seen{' '}
          <Ago ts={issue.lastSeen} />
          {issue.reopenedAt && issue.status === 'open' && ', came back after it was resolved'}
        </p>
      </div>
      <div className="relative shrink-0 max-md:hidden">
        <StatusToggle
          status={issue.status}
          name={issue.title}
          onChange={(status) => setStatus(issue, status)}
        />
      </div>
    </>
  )
}
