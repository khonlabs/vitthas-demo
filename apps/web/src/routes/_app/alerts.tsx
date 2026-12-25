import { createFileRoute } from '@tanstack/react-router'
import { AlertsPage } from '~/features/alerts/alerts-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/alerts')({
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(queries.alerts(deps.project)),
  head: () => ({ meta: [{ title: 'การแจ้งเตือน | Vitthas' }] }),
  component: AlertsPage,
})
