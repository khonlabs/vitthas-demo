import { cn } from 'cn'
import { m } from 'motion/react'
import { type ReactNode, useId } from 'react'
import { ToggleGroup, ToggleGroupItem } from '~/components/ui/toggle-group'

const LOOKS = {
  /** For a filter or a setting, next to other controls. */
  buttons: {
    group: 'h-9 rounded-lg border bg-muted p-0.5',
    item: 'h-full rounded-md! px-3! text-[13px] aria-pressed:font-medium',
    marker: 'inset-0 rounded-md bg-card shadow-xs ring-1 ring-border dark:bg-border',
  },
  /** For what the list below shows. The line runs as wide as the list. */
  tabs: {
    group: 'h-10 w-full gap-1 rounded-none border-b',
    item: 'h-10 flex-none! rounded-none! px-3! hover:text-foreground! aria-pressed:font-medium',
    marker: 'inset-x-0 -bottom-px h-0.5 bg-primary',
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
  look = 'buttons',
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
            'relative flex-auto text-muted-foreground hover:bg-transparent aria-pressed:bg-transparent aria-pressed:text-foreground',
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
