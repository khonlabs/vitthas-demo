import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import type { Deploy, DeployDetail, RouteCompare } from '@vitthas/contracts'
import { BUILD_PREFIX } from '@vitthas/semantics'
import { FileCode2, Hourglass } from 'lucide-react'
import { RouteName, ServiceTag } from '~/components/badges'
import { LayerLegend } from '~/components/layers'
import { List, PageHeader, Section } from '~/components/page'
import { byImpact, describeChange, LayerCompare } from '~/components/route-change'
import { EmptyState } from '~/components/states'
import { count, dateTime, minutes, percent, signedMs } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { CompareChart } from './compare-chart'
import { changedRoutes, isInconclusive } from './impact'

export function DeployPage() {
  const { project } = useScope()
  const { deployId } = useParams({ from: '/_app/deploys/$deployId' })
  const { data } = useSuspenseQuery(queries.deploy(project, deployId))
  const { deploy: d, routes, newErrors, windowMinutes, afterMinutes } = data
  const retimed = changedRoutes(data).filter((r) => r.verdict !== 'errors')
  return (
    <>
      <PageHeader
        title={headline(data)}
        note={
          <>
            <ServiceTag service={d.service} /> {d.version}
            {d.previousVersion && ` replaced ${d.previousVersion}`} on {dateTime(d.ts)}
            {d.author && ` by ${d.author}`}
          </>
        }
      />
      <Change deploy={d} />
      <Section
        title="p95 before and after"
        note={`Compares the ${minutes(windowMinutes)} before the deploy with the ${minutes(afterMinutes)} after it, for every route that passes through ${d.service}. With few requests it looks further, up to 24 hours. An open circle is before, a filled one is after.`}
      >
        {routes.length > 0 ? (
          <CompareChart routes={routes.toSorted(byImpact)} />
        ) : (
          <EmptyState icon={Hourglass} title="No requests on this version yet">
            The result shows up here when requests come in.
          </EmptyState>
        )}
      </Section>
      {retimed.length > 0 && (
        <Section className="mt-12" title="Which layers changed" note="Average time per request">
          <ul className="grid gap-4 lg:grid-cols-2">
            {retimed.map((r) => (
              <LayerChange key={r.routeId} route={r} />
            ))}
          </ul>
          <div className="mt-4">
            <LayerLegend />
          </div>
        </Section>
      )}
      {newErrors.length > 0 && (
        <Section className="mt-12" title="Errors that started after this deploy">
          <List>
            {newErrors.map((e) => (
              <li
                key={e.fingerprint}
                className="relative flex items-center gap-4 px-4 py-3 hover:bg-muted/60"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    to="/errors/$fingerprint"
                    params={{ fingerprint: e.fingerprint }}
                    className="row-link font-semibold break-all"
                  >
                    {e.type}
                  </Link>
                  <p className="font-mono text-[13px] break-words text-muted-foreground">{e.message}</p>
                </div>
                <span className="shrink-0 font-medium tabular-nums">{count(e.count, 'time')}</span>
              </li>
            ))}
          </List>
        </Section>
      )}
    </>
  )
}

/** What changed in this deploy. Only known when CI reports it. */
function Change({ deploy: d }: { deploy: Deploy }) {
  if (d.source === 'detected')
    return (
      <p className="mb-10 rounded-xl border bg-card px-4 py-3 text-muted-foreground">
        {d.version.startsWith(BUILD_PREFIX)
          ? 'The app does not say which commit it runs, so this version is an ID made from its files. It changes when they do. To see the commit here, set service.version to it with every deploy.'
          : 'Vitthas found this version in your traces. Report deploys from CI to also see the commit and the changed files.'}
      </p>
    )
  return (
    <div className="mb-10 rounded-xl border bg-card px-4 py-3">
      <p className="font-medium break-words">
        {d.message}{' '}
        <span className="font-mono text-[13px] font-normal text-muted-foreground">{d.commit}</span>
      </p>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 font-mono text-[13px] text-muted-foreground">
        {d.filesChanged.map((f) => (
          <li key={f} className="flex min-w-0 items-center gap-1.5">
            <FileCode2 className="size-3.5 shrink-0" aria-hidden />
            <span className="break-all">{f}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function headline(detail: DeployDetail) {
  const [first, ...rest] = changedRoutes(detail)
  if (!first) {
    if (detail.newErrors.length > 0) return 'New errors after this deploy'
    if (isInconclusive(detail)) return 'Too few requests after this deploy to compare'
    return 'Nothing got worse after this deploy'
  }
  const { method, path, verdict, before } = first
  const from = verdict === 'errors' ? `, up from ${percent(before.errorRate)}` : ''
  return `${method} ${path} is ${describeChange(first)}${from}${rest.length ? `, and ${count(rest.length, 'more route')} changed` : ''}`
}

const LayerChange = ({ route: r }: { route: RouteCompare }) => (
  <li className="rounded-xl border bg-card p-4">
    <RouteName method={r.method} path={r.path} />
    <p className="mt-1 text-[15px]">
      <strong className="font-semibold">{r.topLayer}</strong> layer {signedMs(r.topLayerDelta)}
    </p>
    <LayerCompare route={r} className="h-4 rounded-md" />
  </li>
)
