import type { RouteCompare } from '@vitthas/contracts'
import { type Tone, ToneBadge } from '~/components/badges'
import { LayerBar } from '~/components/layers'
import { ms, percent, times } from '~/lib/format'
import { totalOf } from '~/lib/layers'

type Verdict = RouteCompare['verdict']

/** order: what hurts users more comes first. */
const VERDICT: Record<Verdict, { tone: Tone; order: number }> = {
  errors: { tone: 'critical', order: 0 },
  slower: { tone: 'critical', order: 1 },
  faster: { tone: 'good', order: 2 },
  same: { tone: 'neutral', order: 3 },
  unsure: { tone: 'neutral', order: 4 },
}

/** What a deploy did to one route, in words that also fit after "is". On its own it starts with a capital. */
export function describeChange({ verdict, before, after }: RouteCompare) {
  switch (verdict) {
    case 'errors':
      return `failing ${percent(after.errorRate)} of requests`
    case 'slower':
      return `${times(after.p95 / before.p95)} slower`
    case 'faster':
      return `${times(before.p95 / after.p95)} faster`
    case 'same':
      return 'about the same'
    case 'unsure':
      return 'too quiet to compare'
  }
}

export const byImpact = (a: RouteCompare, b: RouteCompare) =>
  VERDICT[a.verdict].order - VERDICT[b.verdict].order || b.after.p95 - a.after.p95

export const ChangeBadge = ({ route }: { route: RouteCompare }) => (
  <ToneBadge tone={VERDICT[route.verdict].tone}>
    <span className="inline-block first-letter:uppercase">{describeChange(route)}</span>
  </ToneBadge>
)

/** Average time per request before and after, by layer and on one scale. */
export function LayerCompare({ route, className }: { route: RouteCompare; className?: string }) {
  const max = Math.max(totalOf(route.before.layers), totalOf(route.after.layers))
  return (
    <dl className="mt-2 text-[13px]">
      {(['before', 'after'] as const).map((side) => (
        <div key={side} className="grid grid-cols-[2.75rem_minmax(0,1fr)_3.75rem] items-center gap-2">
          <dt className="text-muted-foreground">{side === 'before' ? 'Before' : 'After'}</dt>
          <dd>
            <LayerBar layers={route[side].layers} max={max} className={className} />
          </dd>
          <dd className="text-right font-medium tabular-nums">{ms(totalOf(route[side].layers))}</dd>
        </div>
      ))}
    </dl>
  )
}
