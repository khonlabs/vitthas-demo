import { createFileRoute } from '@tanstack/react-router'
import { ProjectSettingsPage } from '~/features/settings/project-settings-page'

export const Route = createFileRoute('/_app/settings/project')({
  staticData: { worksWithoutData: true },
  head: () => ({ meta: [{ title: 'ตั้งค่าโปรเจกต์ | Vitthas' }] }),
  component: ProjectSettingsPage,
})
