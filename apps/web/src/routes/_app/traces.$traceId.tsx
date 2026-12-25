import { createFileRoute } from '@tanstack/react-router'
import { TracePage } from '~/features/trace/trace-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/traces/$traceId')({
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: ({ context, params, deps }) =>
    context.queryClient.ensureQueryData(queries.trace(deps.project, params.traceId)),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.trace.method} ${loaderData.trace.path} | Vitthas` : 'Vitthas' },
    ],
  }),
  // state ของการเลือกและซูมเป็นของ trace แต่ละตัว
  remountDeps: ({ params }) => params,
  component: TracePage,
})
