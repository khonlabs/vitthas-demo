import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { type ErrorGroup, type IssueStatus, IssueStatusSchema } from '@vitthas/contracts'
import { CircleCheck } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { Ago } from '~/components/ago'
import { ServiceTag } from '~/components/badges'
import { SparkBars } from '~/components/charts/spark'
import { PageHeader } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { STATUS_LABEL, StatusToggle } from '~/components/status-actions'
import { count } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { OriginBadge } from './origin-badge'
import { useErrorStatus } from './use-error-status'

const pageRoute = getRouteApi('/_app/errors/')

const EMPTY: Record<IssueStatus, string> = {
  open: 'No open errors',
  resolved: 'No resolved errors yet',
  ignored: 'No ignored errors',
}

export function ErrorsPage() {
  const { project, service } = useScope()
  const { status = 'open' } = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.errors(project, service))
  if (!data) return <PageSkeleton />

  const byStatus = Object.groupBy(data, (g) => g.status)
  const shown = byStatus[status] ?? []
  const fresh = byStatus.open?.filter((g) => g.suspectDeploy && !g.reopenedAt).length ?? 0
  return (
    <>
      <PageHeader
        title={
          byStatus.open
            ? `${count(byStatus.open.length, 'open error')}${fresh ? `, ${fresh} new since a deploy` : ''}`
            : 'No open errors'
        }
        note="Errors with the same cause are grouped into one. Counts cover the last 24 hours."
      />
      <Segmented
        label="Status"
        className="mb-4 w-full max-w-md"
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
      <Stale active={isPlaceholderData}>
        {shown.length === 0 ? (
          <EmptyState icon={CircleCheck} title={EMPTY[status]} />
        ) : (
          <ul className="border-t">
            <AnimatePresence initial={false} mode="popLayout">
              {shown.map((g) => (
                <m.li
                  key={g.fingerprint}
                  layout="position"
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
                  className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 border-b bg-background px-2 py-3.5 transition-colors hover:bg-muted/60 lg:grid-cols-[minmax(0,1fr)_8rem_7rem_auto]"
                >
                  <GroupRow group={g} />
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Stale>
    </>
  )
}

function GroupRow({ group: g }: { group: ErrorGroup }) {
  const setStatus = useErrorStatus()
  return (
    <>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            to="/errors/$fingerprint"
            params={{ fingerprint: g.fingerprint }}
            className="row-link min-w-0 truncate text-[15px] font-semibold"
          >
            {g.type}
          </Link>
          <OriginBadge group={g} />
        </div>
        <p className="truncate font-mono text-[13px]">{g.message}</p>
        <p className="truncate text-[13px] text-muted-foreground">
          <ServiceTag service={g.service} /> in {g.thrownIn}
        </p>
      </div>
      <div className="max-lg:hidden">
        <SparkBars values={g.trend} label="Count per hour over the last 24 hours" />
      </div>
      <div className="text-right tabular-nums max-lg:row-start-1 max-lg:col-start-2">
        <p className="font-semibold">{count(g.count, 'time')}</p>
        <p className="text-[13px] text-muted-foreground">
          <Ago ts={g.lastSeen} />
        </p>
      </div>
      <div className="relative w-24 text-right max-lg:hidden">
        <StatusToggle status={g.status} name={g.type} onChange={(status) => setStatus(g, status)} />
      </div>
    </>
  )
}
