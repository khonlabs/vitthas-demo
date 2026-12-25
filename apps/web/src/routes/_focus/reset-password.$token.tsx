import { createFileRoute } from '@tanstack/react-router'
import { LinkExpired, notFoundWhenExpired } from '~/features/account/link-expired'
import { ResetPasswordPage } from '~/features/account/reset-password-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_focus/reset-password/$token')({
  loader: ({ context: { queryClient }, params }) =>
    queryClient.ensureQueryData(queries.passwordReset(params.token)).catch(notFoundWhenExpired),
  head: () => ({ meta: [{ title: 'Set a new password | Vitthas' }] }),
  component: ResetPasswordPage,
  notFoundComponent: LinkExpired,
})
