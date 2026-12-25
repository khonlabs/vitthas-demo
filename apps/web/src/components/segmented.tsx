import { cn } from 'cn'
import { m } from 'motion/react'
import { type ReactNode, useId } from 'react'
import { ToggleGroup, ToggleGroupItem } from '~/components/ui/toggle-group'

const LOOKS = {
  /** For a filter or a setting, next to other controls. */
  pill: {
    group: 'h-9 rounded-full bg-muted p-0.5',
    item: 'h-8 rounded-full! px-3.5! text-[13px] aria-pressed:font-semibold',
    marker: 'inset-0 rounded-full bg-background shadow-xs ring-1 ring-border dark:bg-border',
  },
  /** For what the list below shows. As wide as the list. */
  tabs: {
    group: 'h-12 w-full rounded-none border-b',
    item: 'h-12 rounded-none! px-4! text-[15px] hover:bg-muted! aria-pressed:font-bold',
    marker: 'inset-x-1/2 bottom-0 h-1 w-14 -translate-x-1/2 rounded-full bg-primary',
  },
}

type SegmentedProps<T extends string> = {
  label: string
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  look?: keyof typeof LOOKS
  className?: string
}

/** Pick one of a few options. The marker slides to the new choice. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  look = 'pill',
  className,
}: SegmentedProps<T>) {
  const id = useId()
  const { group, item, marker } = LOOKS[look]
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={([next]) => next && onChange(next as T)}
      spacing={0}
      className={cn(group, className)}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className={cn(
            'relative flex-1 text-muted-foreground hover:bg-transparent aria-pressed:bg-transparent aria-pressed:text-foreground',
            item,
          )}
        >
          {o.value === value && (
            <m.span
              layoutId={id}
              className={cn('absolute', marker)}
              transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
            />
          )}
          <span className="relative">{o.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
