import { createFileRoute } from '@tanstack/react-router'
import { DEFAULT_POLICY } from '~/features/setup/sampling'
import { SetupPage } from '~/features/setup/setup-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/setup')({
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(queries.sampling(deps.project, DEFAULT_POLICY)),
  head: () => ({ meta: [{ title: 'การเชื่อมต่อ | Vitthas' }] }),
  component: SetupPage,
})
