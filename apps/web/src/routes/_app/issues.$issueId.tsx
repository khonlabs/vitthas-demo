import { createFileRoute, redirect } from '@tanstack/react-router'
import { IssuePage } from '~/features/issues/issue-page'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'

export const Route = createFileRoute('/_app/issues/$issueId')({
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: async ({ context, params, deps }) => {
    const issue = await context.queryClient.ensureQueryData(queries.issue(deps.project, params.issueId))
    // ข้อผิดพลาดมีหน้าของตัวเองที่เห็น stack trace และจำนวนครั้ง
    if (issue.kind === 'error')
      throw redirect({
        to: '/errors/$fingerprint',
        params: { fingerprint: issue.fingerprint },
        search: true,
        replace: true,
      })
    // โหลดไม่สำเร็จก็ยังเปิดหน้าได้ ส่วนนั้นรายงานเอง
    await context.queryClient.prefetchQuery(queries.explanation(deps.project, issue.id))
    return { title: issue.title }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'ปัญหา'} | Vitthas` }] }),
  component: IssuePage,
})
