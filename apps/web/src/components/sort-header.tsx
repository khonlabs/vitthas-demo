import { cn } from 'cn'
import { ArrowDown } from 'lucide-react'
import { TableHead } from '~/components/ui/table'

type SortHeaderProps = { label: string; active: boolean; onSort: () => void; className?: string }

/** A table heading that sorts from high to low. */
export function SortHeader({ label, active, onSort, className }: SortHeaderProps) {
  return (
    <TableHead aria-sort={active ? 'descending' : undefined} className={cn('text-right', className)}>
      <button
        type="button"
        onClick={onSort}
        className={cn(
          '-mr-1.5 inline-flex h-8 items-center gap-1 rounded-md px-1.5 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
          !active && 'text-muted-foreground',
        )}
      >
        <ArrowDown className={cn('size-3.5 transition-opacity', !active && 'opacity-0')} aria-hidden />
        {label}
      </button>
    </TableHead>
  )
}
