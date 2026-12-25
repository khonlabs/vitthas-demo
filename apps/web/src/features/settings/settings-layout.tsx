import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useOrganization, useProjectIfAny } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'
import { sectionsFor } from './sections'

export function SettingsLayout({ children }: { children: ReactNode }) {
  const { isAdmin } = useCurrentUser()
  const isOwner = useOrganization().role === 'owner'
  const hasProject = useProjectIfAny() !== undefined
  return (
    <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[12rem_minmax(0,42rem)]">
      <nav aria-label="Settings" className="-mx-1 overflow-x-auto px-1 lg:sticky lg:top-20 lg:self-start">
        <ul className="flex gap-1 lg:flex-col">
          {sectionsFor({ isAdmin, isOwner, hasProject }).map(({ to, label, Icon }) => (
            <li key={to}>
              <Link
                to={to}
                className="flex h-9 items-center gap-2.5 lg:h-8 rounded-md px-3 whitespace-nowrap text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[status=active]:bg-accent data-[status=active]:font-medium data-[status=active]:text-foreground"
              >
                <Icon className="size-4 shrink-0" aria-hidden /> {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
