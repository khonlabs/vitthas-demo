import type { Service } from '@vitthas/contracts'
import { Cog, Globe } from 'lucide-react'

export function ServiceIcon({ kind }: { kind: Service['kind'] }) {
  const Icon = kind === 'worker' ? Cog : Globe
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg border bg-muted">
      <Icon className="size-4" aria-hidden />
    </span>
  )
}
