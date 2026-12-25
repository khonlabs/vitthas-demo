import type { Stats } from '@vitthas/contracts'
import { cn } from 'cn'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { AnimatedNumber } from '~/components/animated-number'
import { Fact, Facts } from '~/components/facts'
import { int, ms, percent } from '~/lib/format'

const ITEMS: { key: keyof Stats; label: string; format: (n: number) => string; upIsBad: boolean }[] = [
  { key: 'p95', label: 'p95, 95% finish within', format: ms, upIsBad: true },
  { key: 'p50', label: 'p50, half finish within', format: ms, upIsBad: true },
  { key: 'errorRate', label: 'Failure rate', format: percent, upIsBad: true },
  { key: 'count', label: 'Requests', format: int, upIsBad: false },
]

/** A change under 5% is normal variation. */
const NOTABLE = 0.05

type StatRowProps = {
  now: Stats
  /** The previous period. null means there is nothing to compare with, and missing means don't compare. */
  before?: Stats | null
}

export function StatRow({ now, before }: StatRowProps) {
  return (
    <Facts>
      {ITEMS.map(({ key, label, format, upIsBad }) => (
        <Fact key={key} label={label}>
          <span className="block text-2xl leading-tight font-semibold tracking-tight">
            <AnimatedNumber value={now[key]} format={format} />
          </span>
          {before !== undefined && (
            <Change now={now[key]} before={before?.[key]} upIsBad={upIsBad} format={format} />
          )}
        </Fact>
      ))}
    </Facts>
  )
}

type ChangeProps = { now: number; before?: number; upIsBad: boolean; format: (n: number) => string }

function Change({ now, before, upIsBad, format }: ChangeProps) {
  if (before === undefined)
    return (
      <span className="text-[13px] font-normal text-muted-foreground">No earlier period to compare with</span>
    )
  // A rise from zero has no ratio, but it always counts as an increase
  const delta = before ? (now - before) / before : now > 0 ? 1 : 0
  const notable = Math.abs(delta) > NOTABLE
  const Icon = delta >= 0 ? ArrowUp : ArrowDown
  return (
    <span className="mt-0.5 block text-[13px] font-normal text-muted-foreground tabular-nums">
      {notable ? (
        <span className={cn('font-medium', upIsBad && (delta > 0 ? 'text-critical-ink' : 'text-good-ink'))}>
          <Icon className="mr-0.5 inline size-3.5 align-[-2px]" aria-hidden />
          {delta > 0 ? 'Up from' : 'Down from'}
        </span>
      ) : (
        'About the same as'
      )}{' '}
      {format(before)} in the previous period
    </span>
  )
}
