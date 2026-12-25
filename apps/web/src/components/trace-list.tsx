import { Link } from '@tanstack/react-router'
import { RouteName, StatusCode } from '~/components/badges'
import { LayerBar } from '~/components/layers'
import { day, ms, timeSec } from '~/lib/format'
import type { TraceSummary } from '~/schemas'

type TraceListProps = {
  traces: TraceSummary[]
  /** ซ่อนชื่อ route เมื่อทั้งรายการเป็น route เดียวกัน */
  hideRoute?: boolean
}

/** รายการคำขอ กดแถวเพื่อเปิด trace แถบสีบอกว่าเวลาหมดไปกับชั้นไหน */
export function TraceList({ traces, hideRoute }: TraceListProps) {
  return (
    <ul className="divide-y border-y">
      {traces.map((t) => (
        <li
          key={t.id}
          className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-2 py-2 transition-colors hover:bg-muted/60 sm:grid-cols-[minmax(0,1fr)_minmax(6rem,14rem)_4.5rem]"
        >
          <Link
            to="/traces/$traceId"
            params={{ traceId: t.id }}
            aria-label={`${t.method} ${t.path} สถานะ ${t.status} ใช้เวลา ${ms(t.duration)} เมื่อ ${day(t.ts)} ${timeSec(t.ts)}`}
            className="row-link flex min-w-0 items-center gap-3"
          >
            <span className="w-20 shrink-0">
              <StatusCode method={t.method} status={t.status} />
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
    </ul>
  )
}
