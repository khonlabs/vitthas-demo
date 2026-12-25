import { createFileRoute } from '@tanstack/react-router'
import { DeployPage } from '~/features/deploys/deploy-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/deploys/$deployId')({
  staticData: { crumb: 'Deploy' },
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: async ({ context, params, deps }) => {
    const { deploy } = await context.queryClient.ensureQueryData(
      queries.deploy(deps.project, params.deployId),
    )
    return { title: `${deploy.service} ${deploy.version}` }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'Deploy'} | Vitthas` }] }),
  component: DeployPage,
})
