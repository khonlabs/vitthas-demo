import { createFileRoute } from '@tanstack/react-router'
import { OverviewPage } from '~/features/overview/overview-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/')({
  staticData: { scope: { range: true, service: true } },
  loaderDeps: ({ search }) => scopeOf(search),
  loader: ({ context: { queryClient }, deps, cause }) =>
    awaitOnEnter(
      cause,
      queryClient.ensureQueryData(queries.overview(deps)),
      queryClient.ensureQueryData(queries.timeline(deps)),
      // Parts of the page. It still opens if one of them fails to load.
      queryClient.prefetchQuery(queries.insights(deps)),
      queryClient.prefetchQuery(queries.issues(deps.project, deps.service)),
      queryClient.prefetchQuery(queries.firingAlerts(deps.project)),
    ),
  head: () => ({ meta: [{ title: 'Overview | Vitthas' }] }),
  component: OverviewPage,
})
