import { createFileRoute } from '@tanstack/react-router'
import { ProjectSettingsPage } from '~/features/settings/project-settings-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/settings/project')({
  staticData: { worksWithoutData: true },
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: ({ context: { queryClient }, deps: { project } }) =>
    queryClient.ensureQueryData(queries.healthCheckSettings(project)),
  head: () => ({ meta: [{ title: 'Project settings | Vitthas' }] }),
  component: ProjectSettingsPage,
})
