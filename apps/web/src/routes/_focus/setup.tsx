import { createFileRoute, redirect } from '@tanstack/react-router'
import { SetupPage } from '~/features/account/setup-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_focus/setup')({
  beforeLoad: async ({ context }) => {
    const { needsSetup } = await context.queryClient.ensureQueryData(queries.session())
    if (!needsSetup) throw redirect({ to: '/' })
  },
  head: () => ({ meta: [{ title: 'Get started | Vitthas' }] }),
  component: SetupPage,
})
