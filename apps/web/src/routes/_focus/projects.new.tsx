import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { NewProjectPage } from '~/features/onboarding/new-project-page'
import { queries } from '~/lib/queries'
import { requireUser } from '~/lib/session'

export const Route = createFileRoute('/_focus/projects/new')({
  validateSearch: z.object({ organization: z.string().optional().catch(undefined) }),
  beforeLoad: requireUser,
  loaderDeps: ({ search }) => search,
  loader: async ({ context: { queryClient }, deps }) => {
    const [organizations] = await Promise.all([
      queryClient.ensureQueryData(queries.organizations()),
      queryClient.ensureQueryData(queries.projects()),
    ])
    const [first] = organizations
    if (!first) throw redirect({ to: '/organizations/new' })
    if (!organizations.some(({ id }) => id === deps.organization))
      throw redirect({ to: '/projects/new', search: { organization: first.id }, replace: true })
  },
  head: () => ({ meta: [{ title: 'Create project | Vitthas' }] }),
  component: NewProjectPage,
})
