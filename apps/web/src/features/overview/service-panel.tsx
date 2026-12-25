import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { Overview } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'
import { CircleCheck, Moon, Rocket } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { Ago } from '~/components/ago'
import { RouteName } from '~/components/badges'
import { IssueList } from '~/components/issue-list'
import { LayerBar, LayerTag } from '~/components/layers'
import { List, Section, TextLink } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { StatRow } from '~/components/stat-row'
import { EmptyState, SectionError } from '~/components/states'
import { buttonVariants } from '~/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/ui/sheet'
import { Skeleton } from '~/components/ui/skeleton'
import { storeLabel } from '~/lib/data-stores'
import { count, ms, percent } from '~/lib/format'
import { presentLayers, totalOf } from '~/lib/layers'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import type { Scope } from '~/lib/search'
import { HealthChecksNote } from './health-checks-note'
import { ServiceIcon } from './service-icon'

const TABS = ['summary', 'routes', 'issues', 'deploys'] as const
type Tab = (typeof TABS)[number]
const LABELS: Record<Tab, string> = {
  summary: 'Summary',
  routes: 'Routes',
  issues: 'Issues',
  deploys: 'Deploys',
}

/** A panel only shows the top of each list. The pages have the rest. */
const SHOWN = 8

type ServicePanelProps = { scope: Scope; service?: string; onClose: () => void }

/** One service in detail, next to the map. The map stays usable, so another service is one click away. */
export function ServicePanel({ scope, service, onClose }: ServicePanelProps) {
  const known = useProject().services.find(({ id }) => id === service)
  // Keeps its content while it slides out
  const [last, setLast] = useState(known)
  if (known && known !== last) setLast(known)
  const [tab, setTab] = useState<Tab>('summary')
  const title = useRef<HTMLHeadingElement>(null)
  return (
    <Sheet
      open={known !== undefined}
      onOpenChange={(open) => !open && onClose()}
      modal={false}
      disablePointerDismissal
    >
      <SheetContent
        overlay={false}
        initialFocus={title}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:top-14 data-[side=right]:sm:h-[calc(100dvh-3.5rem)] data-[side=right]:sm:max-w-xl data-[side=right]:sm:rounded-tl-xl data-[side=right]:sm:border-t"
      >
        {last && (
          <>
            <div className="flex items-start gap-3 px-5 pt-4 pr-14 pb-3">
              <ServiceIcon kind={last.kind} />
              <div className="min-w-0 flex-1">
                <SheetTitle
                  ref={title}
                  tabIndex={-1}
                  className="truncate text-lg leading-tight font-semibold outline-none"
                >
                  {last.id}
                </SheetTitle>
                <SheetDescription>{frameworkLabel(last.framework)}</SheetDescription>
              </div>
              <Link
                to="/requests"
                search={{ service: last.id }}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                See its requests
              </Link>
            </div>
            <Segmented
              label="Show"
              look="tabs"
              className="px-2"
              value={tab}
              onChange={setTab}
              options={TABS.map((value) => ({ value, label: LABELS[value] }))}
            />
            <div className="flex-1 overflow-y-auto p-5">
              <Content tab={tab} scope={{ ...scope, service: last.id }} />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Content({ tab, scope }: { tab: Tab; scope: Scope }) {
  switch (tab) {
    case 'summary':
      return <Summary scope={scope} />
    case 'routes':
      return <Routes scope={scope} />
    case 'issues':
      return <Issues scope={scope} />
    case 'deploys':
      return <Deploys scope={scope} />
  }
}

const Loading = () => <Skeleton className="h-48 rounded-xl" />

function Summary({ scope }: { scope: Scope }) {
  const query = useQuery({ ...queries.overview(scope), placeholderData: undefined, throwOnError: false })
  if (query.isError) return <SectionError query={query} />
  if (!query.data) return <Loading />
  const [own] = query.data.services
  if (!own)
    return (
      <EmptyState icon={Moon} title="No requests in this period">
        {query.data.healthChecks.count > 0
          ? 'The service is running, because it answers health checks. Those are not counted.'
          : 'Try a longer time range, or check that the service is running.'}
      </EmptyState>
    )
  return (
    <div className="space-y-8">
      {/* Counted like the card on the map: every call to this service, also from other services and jobs */}
      <div>
        <StatRow now={own} />
        <HealthChecksNote {...query.data.healthChecks} />
      </div>
      <Layers layers={own.layers} />
      <Connections scope={scope} />
    </div>
  )
}

function Layers({ layers }: Pick<Overview['services'][number], 'layers'>) {
  const total = totalOf(layers)
  return (
    <Section title="Where the time goes" note="Average time per request, without the services it calls.">
      <LayerBar layers={layers} className="h-5 rounded-md" />
      <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
        {presentLayers(layers).map(({ layer, time }) => (
          <div key={layer} className="flex items-center justify-between gap-2">
            <dt>
              <LayerTag layer={layer} />
            </dt>
            <dd className="tabular-nums">
              <span className="font-medium">{ms(time)}</span>{' '}
              <span className="text-muted-foreground">{percent(time / total)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

/** The lines of the map in words. */
function Connections({ scope }: { scope: Scope }) {
  const { data } = useQuery({ ...queries.serviceMap(scope), throwOnError: false })
  if (!data) return null
  const calledBy = data.calls.filter(({ to }) => to === scope.service).map(({ from }) => from)
  const calls = data.calls.filter(({ from }) => from === scope.service).map(({ to }) => to)
  const stores = data.stores
    .filter(({ service }) => service === scope.service)
    .map(({ system }) => storeLabel(system))
  if (calledBy.length + calls.length + stores.length === 0) return null
  return (
    <Section title="Connections">
      <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-y-2">
        {calledBy.length > 0 && <Connection label="Called by">{calledBy.map(ServiceLink)}</Connection>}
        {calls.length > 0 && <Connection label="Calls">{calls.map(ServiceLink)}</Connection>}
        {stores.length > 0 && <Connection label="Data stores">{stores.join(', ')}</Connection>}
      </dl>
    </Section>
  )
}

const Connection = ({ label, children }: { label: string; children: ReactNode }) => (
  <>
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="flex flex-wrap gap-x-4">{children}</dd>
  </>
)

const ServiceLink = (service: string) => (
  <TextLink key={service} to="." search={(prev) => ({ ...prev, open: service })} resetScroll={false}>
    {service}
  </TextLink>
)

function Routes({ scope }: { scope: Scope }) {
  const query = useQuery({ ...queries.routes(scope), placeholderData: undefined, throwOnError: false })
  if (query.isError) return <SectionError query={query} />
  if (!query.data) return <Loading />
  const slowest = query.data.filter(({ healthCheck }) => !healthCheck).toSorted((a, b) => b.p95 - a.p95)
  return (
    <Section
      title="Slowest routes"
      actions={
        <TextLink to="/routes" search={{ service: scope.service }}>
          View all {slowest.length}
        </TextLink>
      }
    >
      <List>
        {slowest.slice(0, SHOWN).map((route) => (
          <li
            key={route.id}
            className="relative flex items-center gap-4 px-4 py-2.5 transition-colors hover:bg-muted"
          >
            <div className="min-w-0 flex-1">
              <Link to="/routes/$routeId" params={{ routeId: route.id }} className="row-link block truncate">
                <RouteName method={route.method} path={route.path} />
              </Link>
              <p className="text-[13px] text-muted-foreground tabular-nums">
                {count(route.count, 'request')}, {percent(route.errorRate)} failed
              </p>
            </div>
            <span className="shrink-0 font-medium tabular-nums">{ms(route.p95)} p95</span>
          </li>
        ))}
      </List>
    </Section>
  )
}

function Issues({ scope }: { scope: Scope }) {
  const query = useQuery({
    ...queries.issues(scope.project, scope.service),
    placeholderData: undefined,
    throwOnError: false,
  })
  if (query.isError) return <SectionError query={query} />
  if (!query.data) return <Loading />
  const open = query.data.filter((issue) => issue.status === 'open')
  if (open.length === 0) return <EmptyState icon={CircleCheck} title="No open issues" />
  return (
    <Section
      title={count(open.length, 'open issue')}
      actions={
        <TextLink to="/issues" search={{ service: scope.service }}>
          View all
        </TextLink>
      }
    >
      <IssueList issues={open.slice(0, SHOWN)} />
    </Section>
  )
}

function Deploys({ scope }: { scope: Scope }) {
  const query = useQuery({
    ...queries.deploys(scope.project, scope.service),
    placeholderData: undefined,
    throwOnError: false,
  })
  if (query.isError) return <SectionError query={query} />
  if (!query.data) return <Loading />
  if (query.data.length === 0) return <EmptyState icon={Rocket} title="No deploys in the last 7 days" />
  return (
    <Section
      title={count(query.data.length, 'deploy')}
      note="From the last 7 days"
      actions={
        <TextLink to="/deploys" search={{ service: scope.service }}>
          View all
        </TextLink>
      }
    >
      <List>
        {query.data.slice(0, SHOWN).map(({ deploy }) => (
          <li key={deploy.id} className="relative px-4 py-3 transition-colors hover:bg-muted">
            <div className="flex items-baseline justify-between gap-4">
              <Link to="/deploys/$deployId" params={{ deployId: deploy.id }} className="row-link font-medium">
                {deploy.version}
              </Link>
              <span className="shrink-0 text-[13px] text-muted-foreground">
                <Ago ts={deploy.ts} />
              </span>
            </div>
            <p className="truncate text-[13px] text-muted-foreground">{deploy.message}</p>
          </li>
        ))}
      </List>
    </Section>
  )
}
