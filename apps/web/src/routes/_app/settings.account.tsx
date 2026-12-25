import { createFileRoute } from '@tanstack/react-router'
import { AccountPage } from '~/features/settings/account-page'

export const Route = createFileRoute('/_app/settings/account')({
  staticData: { worksWithoutData: true },
  head: () => ({ meta: [{ title: 'บัญชีของฉัน | Vitthas' }] }),
  component: AccountPage,
})
