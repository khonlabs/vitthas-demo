import { createFileRoute } from '@tanstack/react-router'
import { LinkExpired } from '~/features/account/link-expired'
import { ResetPasswordPage } from '~/features/account/reset-password-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_focus/reset-password/$token')({
  loader: ({ context: { queryClient }, params }) =>
    queryClient.ensureQueryData(queries.passwordReset(params.token)),
  head: () => ({ meta: [{ title: 'ตั้งรหัสผ่านใหม่ | Vitthas' }] }),
  component: ResetPasswordPage,
  errorComponent: LinkExpired,
})
