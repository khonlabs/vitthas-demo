import { createFileRoute } from '@tanstack/react-router'
import { NewProjectPage } from '~/features/onboarding/new-project-page'
import { queries } from '~/lib/queries'
import { requireUser } from '~/lib/session'

export const Route = createFileRoute('/_focus/projects/new')({
  beforeLoad: requireUser,
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.projects()),
  head: () => ({ meta: [{ title: 'สร้างโปรเจกต์ | Vitthas' }] }),
  component: NewProjectPage,
})
