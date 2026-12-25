import { createFileRoute } from '@tanstack/react-router'
import { NewOrganizationPage } from '~/features/organizations/new-organization-page'
import { queries } from '~/lib/queries'
import { requireUser } from '~/lib/session'

export const Route = createFileRoute('/_focus/organizations/new')({
  beforeLoad: requireUser,
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.organizations()),
  head: () => ({ meta: [{ title: 'Create organization | Vitthas' }] }),
  component: NewOrganizationPage,
})
