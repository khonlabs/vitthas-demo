import { Link } from '@tanstack/react-router'
import type { Insight, RouteCompare } from '@vitthas/contracts'
import { cn } from 'cn'
import { ArrowRight } from 'lucide-react'
import { RouteName } from '~/components/badges'
import { describeChange, LayerCompare } from '~/components/route-change'
import { buttonVariants } from '~/components/ui/button'
import { ms, percent, signedMs, time } from '~/lib/format'

type InsightListProps = { items: Insight[]; focused: Insight; onFocus: (item: Insight) => void }

/** รายการแรก ๆ แสดงรายละเอียด ที่เหลือย่อไว้ให้เห็นครบโดยไม่ต้องเลื่อนไกล */
const DETAILED = 2

/** route เดียวกันอาจแย่ลงจากหลาย deploy */
export const insightKey = ({ deploy, route }: Insight) => `${deploy.id} ${route.routeId}`

/** สิ่งที่แย่ลงหลัง deploy ชี้ที่รายการเพื่อเน้นจุดของ route นั้นบนกราฟ */
export function InsightList({ items, focused, onFocus }: InsightListProps) {
  return (
    <section aria-label="Route ที่แย่ลงหลัง deploy">
      <h2 className="mb-3 text-[17px] leading-snug font-semibold">แย่ลงหลัง deploy</h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
        {items.map((item, index) => {
          const { route: r, deploy, sampleTraceId } = item
          const active = item === focused
          const compact = index >= DETAILED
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
              <p className={cn('mt-2 font-semibold', compact ? 'text-base' : 'text-xl')}>
                {describeChange(r)}
              </p>
              {!compact && <Finding route={r} />}
              <p className="mt-1 text-[13px] text-muted-foreground">
                หลัง {deploy.service} {deploy.version} เวลา {time(deploy.ts)} น.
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
                    ดู trace ตัวอย่าง <ArrowRight aria-hidden />
                  </Link>
                )}
                <Link
                  to="/deploys/$deployId"
                  params={{ deployId: deploy.id }}
                  className={cn(buttonVariants({ size: compact ? 'default' : 'lg', variant: 'ghost' }))}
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
    return <p className="text-[13px] text-muted-foreground">จากเดิม {percent(r.before.errorRate)}</p>
  return (
    <>
      <p className="text-[13px] text-muted-foreground tabular-nums">
        p95 จาก {ms(r.before.p95)} เป็น {ms(r.after.p95)}
      </p>
      <LayerCompare route={r} />
      <p className="mt-1 text-[13px] text-muted-foreground">
        เวลาเฉลี่ย ส่วนที่เพิ่มมากที่สุดคือชั้น {r.topLayer} {signedMs(r.topLayerDelta)}
      </p>
    </>
  )
}
