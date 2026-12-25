import { createFileRoute, notFound } from '@tanstack/react-router'
import { RoutePage } from '~/features/routes/route-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/routes/$routeId')({
  staticData: { crumb: 'Route', scope: { range: true } },
  loaderDeps: ({ search }) => ({ ...scopeOf(search), service: 'all' }),
  loader: async ({ context: { queryClient }, params: { routeId }, deps, cause }) => {
    const projects = await queryClient.ensureQueryData(queries.projects())
    const route = projects.find((p) => p.slug === deps.project)?.routes.find((r) => r.id === routeId)
    if (!route) throw notFound()
    await awaitOnEnter(
      cause,
      queryClient.ensureQueryData(queries.route(deps.project, routeId, deps.range)),
      queryClient.ensureQueryData(queries.timeline(deps, { route: routeId })),
    )
    return { title: `${route.method} ${route.path}` }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'Route'} | Vitthas` }] }),
  component: RoutePage,
})
