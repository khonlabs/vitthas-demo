import { createFileRoute } from '@tanstack/react-router'
import { ErrorPage } from '~/features/errors/error-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/errors/$fingerprint')({
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: async ({ context, params, deps }) => {
    const { group, issueId } = await context.queryClient.ensureQueryData(
      queries.error(deps.project, params.fingerprint),
    )
    // โหลดไม่สำเร็จก็ยังเปิดหน้าได้ ส่วนนั้นรายงานเอง
    if (issueId) await context.queryClient.prefetchQuery(queries.explanation(deps.project, issueId))
    return { title: group.type }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'ข้อผิดพลาด'} | Vitthas` }] }),
  component: ErrorPage,
})
