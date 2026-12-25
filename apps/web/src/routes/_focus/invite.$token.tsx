import { createFileRoute } from '@tanstack/react-router'
import { InvitePage } from '~/features/account/invite-page'
import { LinkExpired, notFoundWhenExpired } from '~/features/account/link-expired'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_focus/invite/$token')({
  loader: ({ context: { queryClient }, params }) =>
    Promise.all([
      queryClient.ensureQueryData(queries.session()),
      queryClient.ensureQueryData(queries.invitation(params.token)).catch(notFoundWhenExpired),
    ]),
  head: () => ({ meta: [{ title: 'Join a team | Vitthas' }] }),
  component: InvitePage,
  notFoundComponent: LinkExpired,
})
