import { createFileRoute } from '@tanstack/react-router'
import { OverviewPage } from '~/features/overview/overview-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/')({
  staticData: { scope: { range: true, service: true } },
  loaderDeps: ({ search }) => scopeOf(search),
  loader: ({ context: { queryClient }, deps }) =>
    Promise.all([
      queryClient.ensureQueryData(queries.overview(deps)),
      queryClient.ensureQueryData(queries.timeline(deps)),
      queryClient.ensureQueryData(queries.errors(deps.project, deps.service)),
      queryClient.ensureQueryData(queries.alerts(deps.project)),
    ]),
  head: () => ({ meta: [{ title: 'ภาพรวม | Vitthas' }] }),
  component: OverviewPage,
})
