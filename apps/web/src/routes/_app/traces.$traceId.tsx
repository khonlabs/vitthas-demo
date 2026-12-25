import { createFileRoute } from '@tanstack/react-router'
import { TracePage } from '~/features/trace/trace-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/traces/$traceId')({
  staticData: { crumb: 'Trace' },
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: ({ context, params, deps }) =>
    context.queryClient.ensureQueryData(queries.trace(deps.project, params.traceId)),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.trace.method} ${loaderData.trace.path} | Vitthas` : 'Vitthas' },
    ],
  }),
  // Selection and zoom state belong to one trace
  remountDeps: ({ params }) => params,
  component: TracePage,
})
