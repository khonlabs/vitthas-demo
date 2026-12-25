import type { RouteCompare } from '@vitthas/contracts'
import { type Tone, ToneBadge } from '~/components/badges'
import { LayerBar } from '~/components/layers'
import { ms, percent, times } from '~/lib/format'
import { totalOf } from '~/lib/layers'

type Verdict = RouteCompare['verdict']

/** order: เรื่องที่กระทบผู้ใช้มากกว่าอยู่ก่อน */
const VERDICT: Record<Verdict, { tone: Tone; order: number }> = {
  errors: { tone: 'critical', order: 0 },
  slower: { tone: 'critical', order: 1 },
  faster: { tone: 'good', order: 2 },
  same: { tone: 'neutral', order: 3 },
  unsure: { tone: 'neutral', order: 4 },
}

/** ผลของ deploy ต่อ route หนึ่ง ใช้คำเดียวกันทุกหน้า */
export function describeChange({ verdict, before, after }: RouteCompare) {
  switch (verdict) {
    case 'errors':
      return `ล้มเหลว ${percent(after.errorRate)}`
    case 'slower':
      return `ช้าลง ${times(after.p95 / before.p95)}`
    case 'faster':
      return `เร็วขึ้น ${times(before.p95 / after.p95)}`
    case 'same':
      return 'เวลาใกล้เคียงเดิม'
    case 'unsure':
      return 'คำขอน้อยเกินสรุป'
  }
}

export const byImpact = (a: RouteCompare, b: RouteCompare) =>
  VERDICT[a.verdict].order - VERDICT[b.verdict].order || b.after.p95 - a.after.p95

export const ChangeBadge = ({ route }: { route: RouteCompare }) => (
  <ToneBadge tone={VERDICT[route.verdict].tone}>{describeChange(route)}</ToneBadge>
)

/** เวลาเฉลี่ยต่อคำขอก่อนและหลัง แยกตามชั้นบนมาตราส่วนเดียวกัน */
export function LayerCompare({ route, className }: { route: RouteCompare; className?: string }) {
  const max = Math.max(totalOf(route.before.layers), totalOf(route.after.layers))
  return (
    <dl className="mt-2 text-[13px]">
      {(['before', 'after'] as const).map((side) => (
        <div key={side} className="grid grid-cols-[2rem_minmax(0,1fr)_3.75rem] items-center gap-2">
          <dt className="text-muted-foreground">{side === 'before' ? 'ก่อน' : 'หลัง'}</dt>
          <dd>
            <LayerBar layers={route[side].layers} max={max} className={className} />
          </dd>
          <dd className="text-right font-medium tabular-nums">{ms(totalOf(route[side].layers))}</dd>
        </div>
      ))}
    </dl>
  )
}
