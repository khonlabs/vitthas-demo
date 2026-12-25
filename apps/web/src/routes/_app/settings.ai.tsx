import { createFileRoute } from '@tanstack/react-router'
import { AiSettingsPage } from '~/features/settings/ai-settings-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_app/settings/ai')({
  staticData: { worksWithoutData: true },
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.aiSetting()),
  head: () => ({ meta: [{ title: 'AI settings | Vitthas' }] }),
  component: AiSettingsPage,
})
