import { Link, useMatches } from '@tanstack/react-router'
import { cn } from 'cn'
import { type ReactNode } from 'react'
import { useOrganization } from '~/lib/scope'
import { useNav, useShownProject } from './use-nav'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** What a page below a menu item shows, such as one trace. The menu item then leads back to the list. */
    crumb?: string
  }
}

const LINK =
  'truncate rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'

/** Where this page is, and the way back up. */
export function Breadcrumbs() {
  const organization = useOrganization()
  const project = useShownProject()
  const section = useNav().find((item) => item.active)
  const crumb = useMatches({ select: (matches) => matches.at(-1)?.staticData.crumb })
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center">
        <Crumb className="max-md:hidden">
          {project ? (
            <Link to="/" search={{ service: undefined }} className={LINK}>
              {project.name}
            </Link>
          ) : (
            <Link to="/projects" className={LINK}>
              {organization.name}
            </Link>
          )}
        </Crumb>
        {section && (
          <Crumb>
            {crumb ? (
              <Link to={section.to} className={LINK}>
                {section.label}
              </Link>
            ) : (
              <Current>{section.label}</Current>
            )}
          </Crumb>
        )}
        {crumb && (
          <Crumb>
            <Current>{crumb}</Current>
          </Crumb>
        )}
      </ol>
    </nav>
  )
}

/** The slash belongs to the next crumb, so a hidden crumb takes nothing else with it. */
const Crumb = ({ className, children }: { className?: string; children: ReactNode }) => (
  <li
    className={cn(
      "flex min-w-0 items-center not-last:after:px-2 not-last:after:text-axis not-last:after:content-['/']",
      className,
    )}
  >
    {children}
  </li>
)

const Current = ({ children }: { children: ReactNode }) => (
  <span aria-current="page" className="truncate font-medium">
    {children}
  </span>
)
