import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { Overview, Project } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'
import { cn } from 'cn'
import { CircleAlert, CircleCheck, Cog, Database, Globe, Moon } from 'lucide-react'
import { type CSSProperties, useEffect, useId, useRef } from 'react'
import { LayerBar, LayerLegend } from '~/components/layers'
import { storeLabel } from '~/lib/data-stores'
import { count, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import type { Scope } from '~/lib/search'
import { layoutMap, type PlacedService } from './map-layout'

type ServiceStats = Overview['services'][number]

/** The map is laid out before anything is drawn, so the height of a card can't depend on its text. */
const CARD = { width: 248, height: 116, stores: 32 }

type ServiceMapProps = {
  scope: Scope
  /** The service whose panel is open. */
  open?: string
}

/** Every service on one canvas, with lines to the services it calls. On small screens the cards form a list. */
export function ServiceMap({ scope, open }: ServiceMapProps) {
  const { services } = useProject()
  const everything = { ...scope, service: 'all' }
  const { data: overview } = useQuery(queries.overview(everything))
  const { data: map } = useQuery({ ...queries.serviceMap(scope), throwOnError: false })
  const { data: issues } = useQuery({ ...queries.issues(scope.project), throwOnError: false })

  const storesOf = (id: string) => map?.stores.filter(({ service }) => service === id) ?? []
  const placed = layoutMap(
    services.map(({ id }) => ({
      id,
      width: CARD.width,
      height: CARD.height + (storesOf(id).length > 0 ? CARD.stores : 0),
    })),
    map?.calls ?? [],
  )
  return (
    <section aria-labelledby="services" className="overflow-hidden rounded-xl border">
      <div
        className={cn(
          'dot-grid overflow-x-auto p-4 transition-[padding] duration-200 md:p-6',
          // Room to scroll a card out from under the panel, which is this wide
          open && 'xl:scroll-pr-[37.5rem] xl:pr-[37.5rem]',
        )}
      >
        <h2 id="services" className="sr-only">
          Services
        </h2>
        <div
          className="relative mx-auto md:h-(--height) md:w-(--width)"
          style={{ '--width': `${placed.width}px`, '--height': `${placed.height}px` } as CSSProperties}
        >
          <Calls {...placed} open={open} />
          <ul className="grid gap-3 md:contents">
            {placed.services.map((place) => (
              <ServiceCard
                key={place.id}
                place={place}
                service={services.find(({ id }) => id === place.id)!}
                stats={overview?.services.find(({ service }) => service === place.id)}
                stores={storesOf(place.id).map(({ system }) => storeLabel(system))}
                openIssues={
                  issues?.filter(({ service, status }) => service === place.id && status === 'open').length
                }
                selected={place.id === open}
                faded={scope.service !== 'all' && scope.service !== place.id}
              />
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t bg-card px-4 py-2.5 max-md:hidden">
        <LayerLegend />
      </div>
    </section>
  )
}

/** The panel of each service lists the same calls as text. */
function Calls({ calls, width, height, open }: ReturnType<typeof layoutMap> & { open?: string }) {
  const arrow = useId()
  return (
    <svg
      aria-hidden
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0 overflow-visible max-md:hidden"
    >
      <defs>
        <marker id={arrow} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={8} markerHeight={8} orient="auto">
          <path d="M1,1L7,4L1,7" fill="none" stroke="context-stroke" strokeWidth={1.25} />
        </marker>
      </defs>
      {calls.map(({ from, to, path }) => (
        <path
          key={`${from} ${to}`}
          d={path}
          fill="none"
          stroke={open === from || open === to ? 'var(--foreground)' : 'var(--dot)'}
          strokeWidth={1.5}
          markerEnd={`url(#${arrow})`}
          className="transition-[stroke] duration-200"
        />
      ))}
    </svg>
  )
}

type ServiceCardProps = {
  place: PlacedService
  service: Project['services'][number]
  /** Missing when it had no requests in this period. */
  stats?: ServiceStats
  stores: string[]
  /** Missing while the issues are unknown. */
  openIssues?: number
  selected: boolean
  faded: boolean
}

function ServiceCard({ place, service, stats, stores, openIssues, selected, faded }: ServiceCardProps) {
  const Icon = service.kind === 'worker' ? Cog : Globe
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [selected])
  return (
    <li
      ref={ref}
      style={
        {
          '--x': `${place.x}px`,
          '--y': `${place.y}px`,
          '--width': `${place.width}px`,
          '--height': `${place.height}px`,
        } as CSSProperties
      }
      className={cn(
        'relative flex flex-col overflow-hidden rounded-xl border bg-card transition-[border-color,box-shadow,opacity] duration-200 hover:border-input md:absolute md:top-(--y) md:left-(--x) md:h-(--height) md:w-(--width)',
        selected && 'border-primary shadow-[0_0_0_1px_var(--primary)] hover:border-primary',
        faded && 'opacity-50',
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 p-3.5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border bg-muted">
            <Icon className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 leading-tight">
            <Link
              to="."
              search={(prev) => ({ ...prev, open: service.id })}
              resetScroll={false}
              className="row-link block truncate font-medium"
            >
              {service.id}
            </Link>
            <p className="truncate text-xs text-muted-foreground">
              {frameworkLabel(service.framework)} {stats?.version}
            </p>
          </div>
        </div>
        {stats ? (
          <>
            <p className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <Health openIssues={openIssues} />
              <span className="text-muted-foreground">
                {ms(stats.p95)} p95, {percent(stats.errorRate)} failed
              </span>
            </p>
            <LayerBar layers={stats.layers} className="h-1.5" />
          </>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Moon className="size-3.5" aria-hidden /> No requests in this period
          </p>
        )}
      </div>
      {stores.length > 0 && (
        <p className="flex h-8 shrink-0 items-center gap-1.5 border-t bg-muted px-3.5 text-xs text-muted-foreground">
          <Database className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{stores.join(', ')}</span>
        </p>
      )}
    </li>
  )
}

function Health({ openIssues }: { openIssues?: number }) {
  if (openIssues === undefined) return <span />
  return openIssues > 0 ? (
    <span className="flex items-center gap-1 font-medium text-critical-ink">
      <CircleAlert className="size-3.5" aria-hidden /> {count(openIssues, 'issue')}
    </span>
  ) : (
    <span className="flex items-center gap-1">
      <CircleCheck className="size-3.5" aria-hidden /> No issues
    </span>
  )
}
