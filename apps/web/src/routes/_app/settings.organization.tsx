import { createFileRoute } from '@tanstack/react-router'
import { OrganizationSettingsPage } from '~/features/settings/organization-settings-page'
import { queries } from '~/lib/queries'
import { loadOrganizationId } from '~/lib/scope'

export const Route = createFileRoute('/_app/settings/organization')({
  staticData: { worksWithoutData: true },
  loaderDeps: ({ search: { project, organization } }) => ({ project, organization }),
  loader: async ({ context: { queryClient }, deps }) =>
    queryClient.ensureQueryData(queries.members(await loadOrganizationId(queryClient, deps))),
  head: () => ({ meta: [{ title: 'Organization settings | Vitthas' }] }),
  component: OrganizationSettingsPage,
})
