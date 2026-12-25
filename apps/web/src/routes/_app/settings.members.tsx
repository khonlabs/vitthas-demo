import { createFileRoute } from '@tanstack/react-router'
import { MembersPage } from '~/features/settings/members-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_app/settings/members')({
  staticData: { worksWithoutData: true },
  loader: async ({ context: { queryClient } }) => {
    const { user } = await queryClient.ensureQueryData(queries.session())
    await Promise.all([
      queryClient.ensureQueryData(queries.members()),
      user?.role === 'owner' && queryClient.ensureQueryData(queries.invitations()),
    ])
  },
  head: () => ({ meta: [{ title: 'สมาชิก | Vitthas' }] }),
  component: MembersPage,
})
