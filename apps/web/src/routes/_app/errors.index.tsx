import { createFileRoute } from '@tanstack/react-router'
import { ErrorsPage } from '~/features/errors/errors-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'
import { ErrorsSearchSchema } from '~/lib/search'

export const Route = createFileRoute('/_app/errors/')({
  staticData: { scope: { service: true } },
  validateSearch: ErrorsSearchSchema,
  loaderDeps: ({ search }) => scopeOf(search),
  loader: ({ context, deps, cause }) =>
    awaitOnEnter(cause, context.queryClient.ensureQueryData(queries.errors(deps.project, deps.service))),
  head: () => ({ meta: [{ title: 'ข้อผิดพลาด | Vitthas' }] }),
  component: ErrorsPage,
})
