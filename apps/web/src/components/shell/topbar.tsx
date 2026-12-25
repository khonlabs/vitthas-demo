import { useMatches } from '@tanstack/react-router'
import type { Range } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'
import { Search } from 'lucide-react'
import { Segmented } from '~/components/segmented'
import { Button } from '~/components/ui/button'
import { Kbd } from '~/components/ui/kbd'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { SidebarTrigger } from '~/components/ui/sidebar'
import { useProject, useProjectIfAny, useScope, useSetScope } from '~/lib/scope'
import type { Scope } from '~/lib/search'
import { useUi } from '~/stores/ui'

/** Pages declare the shared filters they use in the route's staticData, so the bar only shows filters that do something. */
declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    scope?: { range?: boolean; service?: boolean }
  }
}

const RANGES: { value: Range; label: string }[] = [
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
]

export function Topbar() {
  const setCommandOpen = useUi((s) => s.setCommandOpen)
  const declared = useMatches({ select: (matches) => matches.at(-1)?.staticData.scope })
  // Nothing to filter without data
  const controls = useProjectIfAny()?.services.length ? declared : undefined
  const scope = useScope()
  const setScope = useSetScope()
  return (
    <div className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-2 py-2 border-b bg-background/85 px-3 backdrop-blur-md sm:px-5">
      <SidebarTrigger aria-label="Toggle menu" className="size-9 shrink-0" />
      <Button
        variant="outline"
        aria-label="Search or go to"
        onClick={() => setCommandOpen(true)}
        className="h-9 justify-start text-muted-foreground max-md:w-9 max-md:px-0 md:w-64"
      >
        <Search className="max-md:mx-auto" aria-hidden />
        <span className="flex-1 text-left font-normal max-md:hidden">Search or go to…</span>
        <Kbd className="max-md:hidden">⌘K</Kbd>
      </Button>
      <div className="ml-auto flex items-center gap-2">
        {controls?.service && (
          <ServiceSelect value={scope.service} onChange={(service) => setScope({ service })} />
        )}
        {controls?.range && (
          <Segmented
            label="Time range"
            value={scope.range}
            options={RANGES}
            onChange={(range) => setScope({ range })}
            className="shrink-0 max-sm:[&_button]:px-1.5!"
          />
        )}
      </div>
    </div>
  )
}

function ServiceSelect({
  value,
  onChange,
}: {
  value: Scope['service']
  onChange: (v: Scope['service']) => void
}) {
  const { services } = useProject()
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Scope['service'])}>
      <SelectTrigger aria-label="Service" className="h-9! min-w-24 bg-background">
        <SelectValue className="truncate">
          {(v: Scope['service']) => (v === 'all' ? 'All services' : v)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false} className="min-w-52">
        <SelectItem value="all" className="h-9">
          All services
        </SelectItem>
        {services.map((s) => (
          <SelectItem key={s.id} value={s.id} className="h-9">
            {s.id} <span className="text-muted-foreground">{frameworkLabel(s.framework)}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
