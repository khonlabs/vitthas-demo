import { Link } from '@tanstack/react-router'
import type { TraceSummary } from '@vitthas/contracts'
import { cn } from 'cn'
import { RouteName, StatusCode, statusLabel } from '~/components/badges'
import { LayerBar } from '~/components/layers'
import { List } from '~/components/page'
import { day, ms, timeSec } from '~/lib/format'

type TraceListProps = {
  traces: TraceSummary[]
  /** Hides the route when the whole list is about one route. */
  hideRoute?: boolean
}

/** A list of requests. Click a row to open its trace. The colored bar shows which layer took the time. */
export function TraceList({ traces, hideRoute }: TraceListProps) {
  return (
    <List>
      {traces.map((t) => (
        <li
          // A route called several times in one trace has several rows
          key={`${t.id} ${t.ts} ${t.duration}`}
          className={cn(
            'relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2 transition-colors hover:bg-muted/60',
            hideRoute
              ? 'sm:grid-cols-[13.5rem_minmax(0,1fr)_4.5rem]'
              : 'sm:grid-cols-[minmax(0,1fr)_minmax(6rem,14rem)_4.5rem]',
          )}
        >
          <Link
            to="/traces/$traceId"
            params={{ traceId: t.id }}
            aria-label={`${t.method} ${t.path}, status ${statusLabel(t)}, took ${ms(t.duration)}, ${day(t.ts)} ${timeSec(t.ts)}`}
            className="row-link flex min-w-0 items-center gap-3"
          >
            <span className="w-20 shrink-0">
              <StatusCode {...t} />
            </span>
            {!hideRoute && <RouteName method={t.method} path={t.path} className="truncate" />}
            <span className="ml-auto shrink-0 text-[13px] text-muted-foreground tabular-nums max-sm:hidden">
              {day(t.ts)} {timeSec(t.ts)}
            </span>
          </Link>
          <div className="relative max-sm:hidden">
            <LayerBar layers={t.layers} />
          </div>
          <span className="text-right font-medium tabular-nums">{ms(t.duration)}</span>
        </li>
      ))}
    </List>
  )
}
