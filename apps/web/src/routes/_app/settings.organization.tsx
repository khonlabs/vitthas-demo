import { createFileRoute } from '@tanstack/react-router'
import { OrganizationSettingsPage } from '~/features/settings/organization-settings-page'

export const Route = createFileRoute('/_app/settings/organization')({
  staticData: { worksWithoutData: true },
  head: () => ({ meta: [{ title: 'ตั้งค่าองค์กร | Vitthas' }] }),
  component: OrganizationSettingsPage,
})
