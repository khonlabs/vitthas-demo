import { createFileRoute } from '@tanstack/react-router'
import { ProjectsPage } from '~/features/projects/projects-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { loadOrganizationId, scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/projects/')({
  staticData: { scope: { range: true }, worksWithoutData: true, wholeOrganization: true },
  loaderDeps: ({ search }) => ({
    project: search.project,
    organization: search.organization,
    range: scopeOf(search).range,
  }),
  loader: async ({ context: { queryClient }, deps, cause }) => {
    const organization = await loadOrganizationId(queryClient, deps)
    await awaitOnEnter(cause, queryClient.ensureQueryData(queries.projectSummaries(organization, deps.range)))
  },
  head: () => ({ meta: [{ title: 'All projects | Vitthas' }] }),
  component: ProjectsPage,
})
