import { createFileRoute, redirect } from '@tanstack/react-router'
import { SetupPage } from '~/features/account/setup-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_focus/setup')({
  beforeLoad: async ({ context }) => {
    const { needsOwner } = await context.queryClient.ensureQueryData(queries.session())
    if (!needsOwner) throw redirect({ to: '/' })
  },
  head: () => ({ meta: [{ title: 'เริ่มใช้งาน | Vitthas' }] }),
  component: SetupPage,
})
