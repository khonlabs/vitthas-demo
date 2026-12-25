import { createFileRoute, redirect } from '@tanstack/react-router'
import { IssuePage } from '~/features/issues/issue-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/issues/$issueId')({
  staticData: { crumb: 'Issue' },
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: async ({ context, params, deps }) => {
    const issue = await context.queryClient.ensureQueryData(queries.issue(deps.project, params.issueId))
    // Errors have their own page with the stack trace and the count
    if (issue.kind === 'error')
      throw redirect({
        to: '/errors/$fingerprint',
        params: { fingerprint: issue.fingerprint },
        search: true,
        replace: true,
      })
    // The page still opens when this fails. That section reports the problem itself.
    await context.queryClient.prefetchQuery(queries.explanation(deps.project, issue.id))
    return { title: issue.title }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'Issue'} | Vitthas` }] }),
  component: IssuePage,
})
