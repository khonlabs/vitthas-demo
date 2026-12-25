import { useQuery } from '@tanstack/react-query'
import { useMatches, useMatchRoute } from '@tanstack/react-router'
import type { Issue } from '@vitthas/contracts'
import { queries } from '~/lib/queries'
import { useProjectIfAny } from '~/lib/scope'
import { navFor } from './nav'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** Pages about every project of the organization. The menu and the breadcrumbs then leave the current project out. */
    wholeOrganization?: boolean
  }
}

/** The project this page is about, if it is about one. */
export function useShownProject() {
  const project = useProjectIfAny()
  const wholeOrganization = useMatches({
    select: (matches) => matches.at(-1)?.staticData.wholeOrganization ?? false,
  })
  return wholeOrganization ? undefined : project
}

const isOpen = (issue: Issue) => issue.status === 'open'

function useOpenIssues() {
  const project = useShownProject()
  const { data } = useQuery({
    ...queries.issues(project?.slug ?? ''),
    enabled: project !== undefined,
    throwOnError: false,
  })
  return data?.filter(isOpen) ?? []
}

/** The menu items for this page, which one is open, and how many things in each need attention. */
export function useNav() {
  const project = useShownProject()
  const matchRoute = useMatchRoute()
  const issues = useOpenIssues()
  const alerts = useQuery({
    ...queries.firingAlerts(project?.slug ?? ''),
    enabled: project !== undefined,
    throwOnError: false,
  })
  const counts: Partial<Record<string, number>> = { '/issues': issues.length, '/alerts': alerts.data?.count }
  return navFor(project).map((item) => ({
    ...item,
    active:
      !!matchRoute({ to: item.to, fuzzy: item.to !== '/' }) ||
      (item.to === '/requests' && !!matchRoute({ to: '/traces/$traceId' })) ||
      (item.to === '/settings/organization' && !!matchRoute({ to: '/settings', fuzzy: true })),
    count: counts[item.to] ?? 0,
  }))
}

/** The services of this project, and whether something is wrong with each. */
export function useServiceNav() {
  const services = useShownProject()?.services ?? []
  const affected = new Set(useOpenIssues().map((issue) => issue.service))
  return services.map(({ id }) => ({ id, hasIssues: affected.has(id) }))
}
