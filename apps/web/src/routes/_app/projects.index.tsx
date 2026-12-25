import { createFileRoute } from '@tanstack/react-router'
import { ProjectsPage } from '~/features/projects/projects-page'
import { awaitOnEnter } from '~/lib/page-loader'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/projects/')({
  staticData: { scope: { range: true }, worksWithoutData: true },
  loaderDeps: ({ search }) => ({ range: scopeOf(search).range }),
  loader: ({ context, deps, cause }) =>
    awaitOnEnter(cause, context.queryClient.ensureQueryData(queries.projectSummaries(deps.range))),
  head: () => ({ meta: [{ title: 'โปรเจกต์ทั้งหมด | Vitthas' }] }),
  component: ProjectsPage,
})
