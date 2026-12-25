import { createFileRoute } from '@tanstack/react-router'
import { ErrorPage } from '~/features/errors/error-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/errors/$fingerprint')({
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: async ({ context, params, deps }) => {
    const { group } = await context.queryClient.ensureQueryData(
      queries.error(deps.project, params.fingerprint),
    )
    return { title: group.type }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'ข้อผิดพลาด'} | Vitthas` }] }),
  component: ErrorPage,
})
