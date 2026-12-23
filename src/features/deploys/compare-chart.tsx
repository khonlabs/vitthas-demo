import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { ArrowRight } from 'lucide-react'
import { m } from 'motion/react'
import { RouteName, ToneBadge } from '~/components/badges'
import { LATENCY_TICKS, log } from '~/components/charts/scale'
import { int, ms, percent } from '~/lib/format'
import { VERDICT } from '~/lib/verdict'
import type { RouteCompare } from '~/schemas'
import { changeText } from './impact'

const GRID = 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_9rem]'

/** p95 ก่อนและหลังของแต่ละ route บนแกน log เดียวกัน เส้นยิ่งยาวยิ่งเปลี่ยนมาก */
export function CompareChart({ routes }: { routes: RouteCompare[] }) {
  const values = routes.flatMap((r) => [r.before.p95, r.after.p95]).filter((v) => v > 0)
  const domain = [Math.min(...values) / 1.4, Math.max(...values) * 1.4] as const
  const at = log(domain, 0, 100).at
  const ticks = LATENCY_TICKS.filter((t) => t > domain[0] && t < domain[1])
  return (
    <div>
      <div className={cn(GRID, 'h-6 px-2 text-xs text-muted-foreground tabular-nums max-lg:hidden')}>
        <span>Route</span>
        <div className="relative">
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: `${at(t)}%` }}>
              {ms(t)}
            </span>
          ))}
        </div>
        <span className="text-right">ผล</span>
      </div>
      <ul className="divide-y border-y">
        {routes.map((r) => (
          <li
            key={r.routeId}
            className={cn(GRID, 'relative items-center px-2 py-3 transition-colors hover:bg-muted/60')}
          >
            <div className="min-w-0">
              <Link to="/routes/$routeId" params={{ routeId: r.routeId }} className="row-link block truncate">
                <RouteName method={r.method} path={r.path} />
              </Link>
              <p className="text-[13px] text-muted-foreground tabular-nums">
                {int(r.before.count)} และ {int(r.after.count)} คำขอ
              </p>
            </div>
            <div className="relative h-9 max-lg:col-span-2 max-lg:row-start-2">
              {ticks.map((t) => (
                <span
                  key={t}
                  aria-hidden
                  className="absolute inset-y-0 w-px bg-border"
                  style={{ left: `${at(t)}%` }}
                />
              ))}
              {r.before.count > 0 && r.after.count > 0 && <Dumbbell route={r} at={at} />}
            </div>
            <div className="flex flex-col items-end text-right">
              <ToneBadge tone={VERDICT[r.verdict].tone}>{changeText(r)}</ToneBadge>
              <span className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">
                ล้มเหลว {percent(r.before.errorRate)} <ArrowRight className="inline size-3" aria-label="เป็น" />{' '}
                {percent(r.after.errorRate)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Dumbbell({
  route: { before, after, verdict },
  at,
}: {
  route: RouteCompare
  at: (v: number) => number
}) {
  const [a, b] = [at(before.p95), at(after.p95)]
  const moved = verdict === 'slower' || verdict === 'faster'
  const color =
    verdict === 'slower' ? 'var(--critical)' : verdict === 'faster' ? 'var(--good-ink)' : 'var(--dot)'
  const right = b >= a
  return (
    <div
      role="img"
      aria-label={`p95 ก่อน ${ms(before.p95)} หลัง ${ms(after.p95)}`}
      className="text-[13px] tabular-nums"
    >
      <m.span
        className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full opacity-50"
        style={{ background: color }}
        initial={{ left: `${a}%`, width: 0 }}
        animate={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }}
        transition={{ duration: 0.6, ease: [0.25, 1, 0.5, 1] }}
      />
      <span
        className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 bg-background"
        style={{ left: `${a}%`, borderColor: color }}
      />
      <m.span
        className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full"
        style={{ background: color }}
        initial={{ left: `${a}%` }}
        animate={{ left: `${b}%` }}
        transition={{ duration: 0.6, ease: [0.25, 1, 0.5, 1] }}
      />
      {moved && (
        <>
          <Value at={a} side={right ? 'left' : 'right'} muted>
            {ms(before.p95)}
          </Value>
          <Value at={b} side={right ? 'right' : 'left'}>
            {ms(after.p95)}
          </Value>
        </>
      )}
      {!moved && (
        <Value at={Math.max(a, b)} side="right" muted>
          {ms(after.p95)}
        </Value>
      )}
    </div>
  )
}

type ValueProps = { at: number; side: 'left' | 'right'; muted?: boolean; children: string }

const Value = ({ at, side, muted, children }: ValueProps) => (
  <span
    className={cn(
      'absolute top-1/2 -translate-y-1/2 whitespace-nowrap',
      muted ? 'text-muted-foreground' : 'font-semibold',
      side === 'left' && '-translate-x-full',
    )}
    style={{ left: `calc(${at}% ${side === 'left' ? '-' : '+'} 0.75rem)` }}
  >
    {children}
  </span>
)
