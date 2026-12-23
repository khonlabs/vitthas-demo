import { createFileRoute } from '@tanstack/react-router'
import { RoutesPage } from '~/features/routes/routes-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'
import { RoutesSearchSchema } from '~/schemas'

export const Route = createFileRoute('/routes/')({
  staticData: { scope: { range: true, service: true } },
  validateSearch: RoutesSearchSchema,
  loaderDeps: ({ search }) => scopeOf(search),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(queries.routes(deps)),
  head: () => ({ meta: [{ title: 'Routes | Vitthas' }] }),
  component: RoutesPage,
})
