import { createFileRoute } from '@tanstack/react-router'
import { MembersPage } from '~/features/settings/members-page'
import { queries } from '~/lib/queries'
import { loadOrganizationId } from '~/lib/scope'

export const Route = createFileRoute('/_app/settings/members')({
  staticData: { worksWithoutData: true },
  loaderDeps: ({ search: { project, organization } }) => ({ project, organization }),
  loader: async ({ context: { queryClient }, deps }) => {
    const [id, organizations] = await Promise.all([
      loadOrganizationId(queryClient, deps),
      queryClient.ensureQueryData(queries.organizations()),
    ])
    const isOwner = organizations.find((organization) => organization.id === id)?.role === 'owner'
    await Promise.all([
      queryClient.ensureQueryData(queries.members(id)),
      isOwner && queryClient.ensureQueryData(queries.invitations(id)),
    ])
  },
  head: () => ({ meta: [{ title: 'Members | Vitthas' }] }),
  component: MembersPage,
})
