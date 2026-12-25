import { cn } from 'cn'

/** How many things need attention. */
export const CountBadge = ({ count, className }: { count: number; className?: string }) => (
  <span
    className={cn(
      'grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-critical-strong px-1.5 text-xs font-semibold text-white tabular-nums',
      className,
    )}
  >
    {count}
  </span>
)
