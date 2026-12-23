import { createFileRoute } from '@tanstack/react-router'
import { RoutePage } from '~/features/routes/route-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/routes/$routeId')({
  staticData: { scope: { range: true } },
  loaderDeps: ({ search }) => ({ ...scopeOf(search), service: 'all' }),
  loader: async ({ context: { queryClient }, params: { routeId }, deps }) => {
    const [{ route }] = await Promise.all([
      queryClient.ensureQueryData(queries.route(deps.project, routeId, deps.range)),
      queryClient.ensureQueryData(queries.timeline(deps, routeId)),
    ])
    return { title: `${route.method} ${route.path}` }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'Route'} | Vitthas` }] }),
  component: RoutePage,
})
