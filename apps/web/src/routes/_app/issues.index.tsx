import { createFileRoute } from '@tanstack/react-router'
import { IssuesPage } from '~/features/issues/issues-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'
import { StatusSearchSchema } from '~/lib/search'

export const Route = createFileRoute('/_app/issues/')({
  staticData: { scope: { service: true } },
  validateSearch: StatusSearchSchema,
  loaderDeps: ({ search }) => scopeOf(search),
  loader: ({ context, deps, cause }) =>
    awaitOnEnter(cause, context.queryClient.ensureQueryData(queries.issues(deps.project, deps.service))),
  head: () => ({ meta: [{ title: 'Issues | Vitthas' }] }),
  component: IssuesPage,
})
