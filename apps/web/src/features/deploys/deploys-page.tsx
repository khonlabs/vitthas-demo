import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { DeployDetail } from '@vitthas/contracts'
import { cn } from 'cn'
import { Rocket } from 'lucide-react'
import { Ago } from '~/components/ago'
import { PageHeader } from '~/components/page'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { count, day, minutes, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { changedRoutes, Impact } from './impact'

const isHarmful = (d: DeployDetail) =>
  d.newErrors.length > 0 || changedRoutes(d).some((r) => r.verdict !== 'faster')

export function DeploysPage() {
  const { project, service } = useScope()
  const { data, isPlaceholderData } = useQuery(queries.deploys(project, service))
  if (!data) return <PageSkeleton />
  if (!data.length)
    return (
      <EmptyState icon={Rocket} title="No deploys in the last 7 days">
        Vitthas adds a deploy when it sees a new version in your traces, or when your CI reports one.
      </EmptyState>
    )
  const harmful = data.filter(isHarmful).length
  return (
    <Stale active={isPlaceholderData}>
      <PageHeader
        title={
          harmful
            ? `Something got worse after ${harmful} of ${count(data.length, 'deploy')}`
            : 'Nothing got worse after a deploy'
        }
        note={`Deploys from the last 7 days, each compared over the ${minutes(data[0].windowMinutes)} before and after.`}
      />
      <ol>
        {data.map((detail) => (
          <Entry key={detail.deploy.id} detail={detail} />
        ))}
      </ol>
    </Stale>
  )
}

function Entry({ detail }: { detail: DeployDetail }) {
  const { deploy: d } = detail
  return (
    <li className="group/entry relative grid gap-x-5 pb-4 pl-8 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:pl-0">
      <div className="tabular-nums sm:pt-4 sm:text-right">
        <p className="font-semibold">{time(d.ts)}</p>
        <p className="text-[13px] text-muted-foreground">
          {day(d.ts)}
          <span className="sm:hidden">, </span>
          <span className="sm:block">
            <Ago ts={d.ts} />
          </span>
        </p>
      </div>
      <span
        aria-hidden
        className="absolute top-2 -bottom-2 left-2 w-px bg-axis group-last/entry:hidden sm:top-6 sm:left-[7.35rem] sm:-bottom-6"
      />
      <span
        aria-hidden
        className={cn(
          'absolute top-1.5 left-[3px] size-3 rounded-full ring-4 ring-background sm:top-5 sm:left-[7.02rem]',
          isHarmful(detail) ? 'bg-critical' : 'bg-axis',
        )}
      />
      <div className="relative mt-2 grid gap-x-8 gap-y-3 rounded-xl border p-4 transition-[border-color,box-shadow] duration-200 hover:border-primary/60 hover:shadow-md sm:mt-0 sm:ml-5 lg:grid-cols-2">
        <div className="min-w-0">
          <Link
            to="/deploys/$deployId"
            params={{ deployId: d.id }}
            className="row-link text-[15px] font-semibold"
          >
            {d.service} {d.version}
          </Link>
          <p className="break-words">{d.message}</p>
          <p className="text-[13px] text-muted-foreground">
            {d.author} <span className="font-mono">{d.commit}</span>
          </p>
        </div>
        <Impact detail={detail} />
      </div>
    </li>
  )
}
