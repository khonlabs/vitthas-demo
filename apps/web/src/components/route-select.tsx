import { cn } from 'cn'
import { RouteName } from '~/components/badges'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { useProject } from '~/lib/scope'

type RouteSelectProps = {
  /** 'all' หรือรหัส route */
  value: string
  onChange: (id: string) => void
  id?: string
  className?: string
}

export function RouteSelect({ value, onChange, id, className }: RouteSelectProps) {
  const { routes } = useProject()
  const selected = routes.find((r) => r.id === value)
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger
        id={id}
        aria-label={id ? undefined : 'Route'}
        className={cn('h-9! max-w-full', className)}
      >
        <SelectValue>
          {selected ? <RouteName method={selected.method} path={selected.path} /> : 'ทุก route'}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start" className="min-w-64">
        <SelectItem value="all" className="h-9">
          ทุก route
        </SelectItem>
        {routes.map((r) => (
          <SelectItem key={r.id} value={r.id} className="h-9">
            <RouteName method={r.method} path={r.path} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
