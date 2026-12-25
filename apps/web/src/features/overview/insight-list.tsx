import { Link } from '@tanstack/react-router'
import type { Insight, RouteCompare } from '@vitthas/contracts'
import { cn } from 'cn'
import { ArrowRight } from 'lucide-react'
import { RouteName } from '~/components/badges'
import { describeChange, LayerCompare } from '~/components/route-change'
import { buttonVariants } from '~/components/ui/button'
import { ms, percent, signedMs, time } from '~/lib/format'

type InsightListProps = { items: Insight[]; focused: Insight; onFocus: (item: Insight) => void }

/** The first items show details. The rest are compact, so everything is visible without much scrolling. */
const DETAILED = 2

/** The same route can get worse because of several deploys. */
export const insightKey = ({ deploy, route }: Insight) => `${deploy.id} ${route.routeId}`

/** What got worse after a deploy. Hover an item to highlight that route's dots on the chart. */
export function InsightList({ items, focused, onFocus }: InsightListProps) {
  return (
    <section aria-label="Routes that got worse after a deploy">
      <h2 className="mb-3 text-[17px] leading-snug font-semibold">Worse after a deploy</h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
        {items.map((item, index) => {
          const { route: r, deploy, sampleTraceId } = item
          const active = item === focused
          const compact = index >= DETAILED
          return (
            // Pointing at an item only highlights its dots in the chart. Nothing depends on it.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
            <li
              key={insightKey(item)}
              onPointerEnter={() => onFocus(item)}
              onFocus={() => onFocus(item)}
              className={cn(
                'rounded-xl border p-4 transition-[border-color,box-shadow] duration-200',
                active && 'border-primary shadow-[0_0_0_1px_var(--primary)]',
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={cn('size-2.5 rounded-full transition-colors', active ? 'bg-primary' : 'bg-axis')}
                />
                <RouteName method={r.method} path={r.path} />
              </div>
              <p
                className={cn('mt-2 font-semibold first-letter:uppercase', compact ? 'text-base' : 'text-xl')}
              >
                {describeChange(r)}
              </p>
              {!compact && <Finding route={r} />}
              <p className="mt-1 text-[13px] text-muted-foreground">
                After {deploy.service} {deploy.version} at {time(deploy.ts)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {sampleTraceId && (
                  <Link
                    to="/traces/$traceId"
                    params={{ traceId: sampleTraceId }}
                    className={cn(
                      buttonVariants({
                        size: compact ? 'default' : 'lg',
                        variant: compact ? 'outline' : 'default',
                        className: 'px-3',
                      }),
                    )}
                  >
                    Open an example trace <ArrowRight aria-hidden />
                  </Link>
                )}
                <Link
                  to="/deploys/$deployId"
                  params={{ deployId: deploy.id }}
                  className={cn(buttonVariants({ size: compact ? 'default' : 'lg', variant: 'ghost' }))}
                >
                  Compare before and after
                </Link>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Finding({ route: r }: { route: RouteCompare }) {
  if (r.verdict === 'errors')
    return <p className="text-[13px] text-muted-foreground">Up from {percent(r.before.errorRate)}</p>
  return (
    <>
      <p className="text-[13px] text-muted-foreground tabular-nums">
        p95 went from {ms(r.before.p95)} to {ms(r.after.p95)}
      </p>
      <LayerCompare route={r} />
      <p className="mt-1 text-[13px] text-muted-foreground">
        Average time. The {r.topLayer} layer grew the most, {signedMs(r.topLayerDelta)}.
      </p>
    </>
  )
}
