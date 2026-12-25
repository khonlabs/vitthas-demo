import { createFileRoute, redirect } from '@tanstack/react-router'
import { NewProjectPage } from '~/features/onboarding/new-project-page'
import { queries } from '~/lib/queries'

export const Route = createFileRoute('/_focus/projects/new')({
  beforeLoad: async ({ context, location }) => {
    const { needsOwner, user } = await context.queryClient.ensureQueryData(queries.session())
    if (needsOwner) throw redirect({ to: '/setup' })
    if (!user) throw redirect({ to: '/login', search: { next: location.href } })
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.projects()),
  head: () => ({ meta: [{ title: 'สร้างโปรเจกต์ | Vitthas' }] }),
  component: NewProjectPage,
})
