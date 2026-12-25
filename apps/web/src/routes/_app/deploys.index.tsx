import { createFileRoute } from '@tanstack/react-router'
import { DeploysPage } from '~/features/deploys/deploys-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/deploys/')({
  staticData: { scope: { service: true } },
  loaderDeps: ({ search }) => scopeOf(search),
  loader: ({ context, deps, cause }) =>
    awaitOnEnter(cause, context.queryClient.ensureQueryData(queries.deploys(deps.project, deps.service))),
  head: () => ({ meta: [{ title: 'Deploys | Vitthas' }] }),
  component: DeploysPage,
})
