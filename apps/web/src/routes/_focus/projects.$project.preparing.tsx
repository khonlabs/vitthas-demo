import { createFileRoute, redirect } from '@tanstack/react-router'
import { PreparingSamplePage } from '~/features/onboarding/preparing-sample-page'
import { queries } from '~/lib/queries'
import { requireUser } from '~/lib/session'

export const Route = createFileRoute('/_focus/projects/$project/preparing')({
  beforeLoad: requireUser,
  loader: async ({ context, params }) => {
    const projects = await context.queryClient.fetchQuery({ ...queries.projects(), staleTime: 0 })
    const project = projects.find(({ slug }) => slug === params.project)
    if (project?.sample !== 'preparing') throw redirect({ to: '/', search: { project: project?.slug } })
  },
  head: () => ({ meta: [{ title: 'กำลังเตรียมข้อมูลตัวอย่าง | Vitthas' }] }),
  component: PreparingSamplePage,
})
