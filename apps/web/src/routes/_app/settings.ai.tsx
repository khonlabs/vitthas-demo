import { createFileRoute } from '@tanstack/react-router'
import { AiSettingsPage } from '~/features/settings/ai-settings-page'
import { queries } from '~/lib/queries'
import { loadOrganizationId } from '~/lib/scope'

export const Route = createFileRoute('/_app/settings/ai')({
  staticData: { worksWithoutData: true },
  loaderDeps: ({ search: { project, organization } }) => ({ project, organization }),
  loader: async ({ context: { queryClient }, deps }) =>
    queryClient.ensureQueryData(queries.aiSetting(await loadOrganizationId(queryClient, deps))),
  head: () => ({ meta: [{ title: 'AI settings | Vitthas' }] }),
  component: AiSettingsPage,
})
