import { createFileRoute } from '@tanstack/react-router'
import { EmailSettingsPage } from '~/features/settings/email-settings-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_app/settings/email')({
  staticData: { worksWithoutData: true },
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.emailSettings()),
  head: () => ({ meta: [{ title: 'Email settings | Vitthas' }] }),
  component: EmailSettingsPage,
})
