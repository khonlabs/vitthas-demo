import { cn } from 'cn'
import { m } from 'motion/react'
import { type ReactNode, useId } from 'react'
import { ToggleGroup, ToggleGroupItem } from '~/components/ui/toggle-group'

type SegmentedProps<T extends string> = {
  label: string
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  className?: string
}

/** เลือกหนึ่งจากไม่กี่ตัวเลือก แถบที่เลือกเลื่อนไปหาตัวเลือกใหม่ */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: SegmentedProps<T>) {
  const id = useId()
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={([next]) => next && onChange(next as T)}
      spacing={0}
      className={cn('h-9 rounded-lg bg-muted p-0.5', className)}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className="relative h-8 flex-1 rounded-md! px-3! text-[13px] text-muted-foreground hover:bg-transparent aria-pressed:bg-transparent aria-pressed:text-foreground"
        >
          {o.value === value && (
            <m.span
              layoutId={id}
              className="absolute inset-0 rounded-md bg-background shadow-sm ring-1 ring-foreground/5 dark:bg-accent"
              transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
            />
          )}
          <span className="relative">{o.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
