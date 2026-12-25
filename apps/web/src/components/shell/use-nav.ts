import { useQuery } from '@tanstack/react-query'
import { useMatchRoute } from '@tanstack/react-router'
import { queries } from '~/lib/queries'
import { useProjectIfAny } from '~/lib/scope'
import { navFor } from './nav'

/** The menu items for this project, which one is open, and how many things in each need attention. */
export function useNav() {
  const project = useProjectIfAny()
  const matchRoute = useMatchRoute()
  const options = { enabled: project !== undefined, throwOnError: false }
  const issues = useQuery({ ...queries.issues(project?.slug ?? ''), ...options })
  const alerts = useQuery({ ...queries.firingAlerts(project?.slug ?? ''), ...options })
  const counts: Partial<Record<string, number>> = {
    '/issues': issues.data?.filter((issue) => issue.status === 'open').length,
    '/alerts': alerts.data?.count,
  }
  return navFor(project).map((item) => ({
    ...item,
    active:
      !!matchRoute({ to: item.to, fuzzy: item.to !== '/' }) ||
      (item.to === '/requests' && !!matchRoute({ to: '/traces/$traceId' })),
    count: counts[item.to] ?? 0,
  }))
}
