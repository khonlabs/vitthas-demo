import type { RouteRef } from '@vitthas/contracts'
import { cn } from 'cn'
import { RouteName } from '~/components/badges'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'

type RouteSelectProps = {
  routes: RouteRef[]
  /** The route ID, or null for all routes. */
  value: string | null
  onChange: (id: string | null) => void
  id?: string
  className?: string
}

export function RouteSelect({ routes, value, onChange, id, className }: RouteSelectProps) {
  // The same path can exist in several services, such as a gateway that forwards requests
  const showService = new Set(routes.map((r) => r.service)).size > 1
  const selected = routes.find((r) => r.id === value)
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        id={id}
        aria-label={id ? undefined : 'Route'}
        className={cn('h-9! max-w-full', className)}
      >
        <SelectValue>
          {selected ? (
            <RouteName method={selected.method} path={selected.path} />
          ) : value ? (
            'This route has no requests anymore'
          ) : (
            'All routes'
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start" className="w-max min-w-64">
        <SelectItem value={null} className="h-9">
          All routes
        </SelectItem>
        {routes.map((r) => (
          <SelectItem key={r.id} value={r.id} className="h-9">
            <RouteName method={r.method} path={r.path} />
            {showService && (
              <span className="ml-auto pl-4 text-[13px] text-muted-foreground">{r.service}</span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
