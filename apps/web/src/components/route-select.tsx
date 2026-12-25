import type { RouteRef } from '@vitthas/contracts'
import { cn } from 'cn'
import { RouteName } from '~/components/badges'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'

type RouteSelectProps = {
  routes: RouteRef[]
  /** รหัส route หรือ null เมื่อเลือกทุก route */
  value: string | null
  onChange: (id: string | null) => void
  id?: string
  className?: string
}

export function RouteSelect({ routes, value, onChange, id, className }: RouteSelectProps) {
  // path เดียวกันมีได้หลายบริการ เช่น gateway ที่ส่งคำขอต่อ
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
            'ไม่มีคำขอของ route นี้แล้ว'
          ) : (
            'ทุก route'
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start" className="w-max min-w-64">
        <SelectItem value={null} className="h-9">
          ทุก route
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
