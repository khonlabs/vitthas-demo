import { createFileRoute } from '@tanstack/react-router'
import { DeploysPage } from '~/features/deploys/deploys-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/deploys/')({
  staticData: { scope: { service: true } },
  loaderDeps: ({ search }) => scopeOf(search),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(queries.deploys(deps.project, deps.service)),
  head: () => ({ meta: [{ title: 'Deploy | Vitthas' }] }),
  component: DeploysPage,
})
