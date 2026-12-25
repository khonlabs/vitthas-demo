import { createFileRoute } from '@tanstack/react-router'
import { ConnectPage } from '~/features/connect/connect-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/connect')({
  staticData: { worksWithoutData: true },
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(queries.connection(deps.project)),
  head: () => ({ meta: [{ title: 'การเชื่อมต่อ | Vitthas' }] }),
  component: ConnectPage,
})
