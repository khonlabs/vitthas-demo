import { createFileRoute } from '@tanstack/react-router'
import { RequestsPage } from '~/features/requests/requests-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'
import { RequestsSearchSchema } from '~/lib/search'

export const Route = createFileRoute('/_app/requests')({
  staticData: { scope: { range: true, service: true } },
  validateSearch: RequestsSearchSchema,
  loaderDeps: ({ search }) => ({ scope: scopeOf(search), search: RequestsSearchSchema.parse(search) }),
  loader: ({ context: { queryClient }, deps: { scope, search }, cause }) =>
    awaitOnEnter(
      cause,
      queryClient.ensureQueryData(queries.requests(scope, search)),
      queryClient.ensureQueryData(queries.timeline(scope, search)),
    ),
  head: () => ({ meta: [{ title: 'Requests | Vitthas' }] }),
  component: RequestsPage,
})
