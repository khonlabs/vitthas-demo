import { createFileRoute } from '@tanstack/react-router'
import { RequestsPage } from '~/features/requests/requests-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'
import { RequestsSearchSchema } from '~/schemas'

export const Route = createFileRoute('/requests')({
  staticData: { scope: { range: true, service: true } },
  validateSearch: RequestsSearchSchema,
  loaderDeps: ({ search }) => ({ scope: scopeOf(search), search: RequestsSearchSchema.parse(search) }),
  loader: ({ context: { queryClient }, deps: { scope, search } }) =>
    Promise.all([
      queryClient.ensureQueryData(queries.requests(scope, search)),
      queryClient.ensureQueryData(queries.timeline(scope, search.route)),
    ]),
  head: () => ({ meta: [{ title: 'คำขอ | Vitthas' }] }),
  component: RequestsPage,
})
