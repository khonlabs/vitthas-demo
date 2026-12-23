import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { ArrowRight } from 'lucide-react'
import { RouteName } from '~/components/badges'
import { LayerBar } from '~/components/layers'
import { buttonVariants } from '~/components/ui/button'
import { ms, percent, signedMs, time, times } from '~/lib/format'
import { totalOf } from '~/lib/layers'
import type { Insight, RouteCompare } from '~/schemas'

type InsightListProps = { items: Insight[]; focused: Insight; onFocus: (item: Insight) => void }

/** route เดียวกันอาจแย่ลงจากหลาย deploy */
export const insightKey = ({ deploy, route }: Insight) => `${deploy.id} ${route.routeId}`

/** สิ่งที่แย่ลงหลัง deploy ชี้ที่รายการเพื่อเน้นจุดของ route นั้นบนกราฟ */
export function InsightList({ items, focused, onFocus }: InsightListProps) {
  return (
    <section aria-label="Route ที่แย่ลงหลัง deploy">
      <h2 className="mb-3 text-[17px] leading-snug font-semibold">แย่ลงหลัง deploy</h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
        {items.map((item) => {
          const { route: r, deploy, sampleTraceId } = item
          const active = item === focused
          return (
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
              <Finding route={r} />
              <p className="mt-2 text-[13px] text-muted-foreground">
                หลัง {deploy.service} {deploy.version} เวลา {time(deploy.ts)} น.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  to="/traces/$traceId"
                  params={{ traceId: sampleTraceId }}
                  className={buttonVariants({ size: 'lg', className: 'px-3.5' })}
                >
                  ดู trace ตัวอย่าง <ArrowRight aria-hidden />
                </Link>
                <Link
                  to="/deploys/$deployId"
                  params={{ deployId: deploy.id }}
                  className={buttonVariants({ size: 'lg', variant: 'ghost' })}
                >
                  เทียบก่อนและหลัง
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
    return (
      <>
        <p className="mt-2 text-xl font-semibold">ล้มเหลว {percent(r.after.errorRate)}</p>
        <p className="text-[13px] text-muted-foreground">จากเดิม {percent(r.before.errorRate)}</p>
      </>
    )
  const max = Math.max(totalOf(r.before.layers), totalOf(r.after.layers))
  return (
    <>
      <p className="mt-2 text-xl font-semibold">ช้าลง {times(r.after.p95 / r.before.p95)}</p>
      <p className="text-[13px] text-muted-foreground">
        เวลาที่เพิ่มอยู่ในชั้น {r.topLayer} เฉลี่ย {signedMs(r.topLayerDelta)}
      </p>
      <dl className="mt-2 text-[13px]">
        {(['before', 'after'] as const).map((side) => (
          <div key={side} className="grid grid-cols-[2rem_minmax(0,1fr)_3.75rem] items-center gap-2">
            <dt className="text-muted-foreground">{side === 'before' ? 'ก่อน' : 'หลัง'}</dt>
            <dd>
              <LayerBar layers={r[side].layers} max={max} />
            </dd>
            <dd className="text-right font-medium tabular-nums">{ms(r[side].p95)}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
