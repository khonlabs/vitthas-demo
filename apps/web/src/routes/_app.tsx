import { createFileRoute, Outlet, redirect, retainSearchParams, useMatches } from '@tanstack/react-router'
import { AppSidebar } from '~/components/shell/app-sidebar'
import { CommandMenu } from '~/components/shell/command-menu'
import { Topbar } from '~/components/shell/topbar'
import { SidebarInset, SidebarProvider } from '~/components/ui/sidebar'
import { FirstTracePage } from '~/features/onboarding/first-trace-page'
import { SampleBanner } from '~/features/onboarding/sample-banner'
import { queries } from '~/lib/queries'
import { scopeOf, useProjectIfAny } from '~/lib/scope'
import { ScopeSearchSchema } from '~/lib/search'
import { requireUser } from '~/lib/session'
import { useUi } from '~/stores/ui'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** หน้าที่เปิดได้แม้โปรเจกต์ยังไม่เคยได้รับ trace */
    worksWithoutData?: boolean
  }
}

/** หน้าขององค์กร เปิดได้ตั้งแต่ยังไม่มีโปรเจกต์ จึงชวนคนเข้ามาก่อนได้ */
const OPENS_WITHOUT_PROJECT = /^\/(projects|settings(?!\/project))(\/|$)/

/** ทุกหน้าที่ต้องเข้าสู่ระบบ ดูข้อมูลของโปรเจกต์ใดโปรเจกต์หนึ่ง หรือจัดการองค์กรที่โปรเจกต์อยู่ */
export const Route = createFileRoute('/_app')({
  validateSearch: ScopeSearchSchema,
  // ตัวกรองติดไปทุกหน้าโดยลิงก์ไม่ต้องส่งเอง
  search: { middlewares: [retainSearchParams(['project', 'organization', 'range', 'service'])] },
  // ทำใน beforeLoad เพราะ loader ของหน้าย่อยจะยังไม่เริ่มดึงข้อมูลจนกว่าจะรู้ว่าเป็นโปรเจกต์ไหน
  beforeLoad: async ({ context, search, location }) => {
    await requireUser({ context, location })
    const { queryClient } = context
    const wanted = scopeOf(search)
    const [organizations, projects] = await Promise.all([
      queryClient.ensureQueryData(queries.organizations()),
      queryClient.ensureQueryData(queries.projects()),
    ])
    const project = projects.find((p) => p.slug === wanted.project)
    if (project) {
      if (project.sample === 'preparing')
        throw redirect({ to: '/projects/$project/preparing', params: { project: project.slug } })
      if (wanted.service !== 'all' && !project.services.some((s) => s.id === wanted.service))
        throw redirect({ to: '/', search: { project: project.slug, service: undefined } })
      return
    }

    // เปิดมาแล้วเจองานจริงก่อน ข้อมูลตัวอย่างเป็นแค่ของลอง
    const firstIn = (organizationId?: string) => {
      const candidates = projects.filter((p) => !organizationId || p.organizationId === organizationId)
      return candidates.find((p) => !p.sample) ?? candidates[0]
    }
    const chosen = organizations.find((o) => o.id === search.organization)
    const first = firstIn(chosen?.id)
    if (first)
      // ลิงก์ที่ไม่ระบุโปรเจกต์อยู่หน้าเดิม ส่วนลิงก์เก่าที่ไม่มีโปรเจกต์นั้นแล้วพาไปภาพรวม
      throw wanted.project
        ? redirect({ to: '/', search: { project: first.slug, service: undefined, organization: undefined } })
        : redirect({
            to: location.pathname,
            search: { ...location.search, project: first.slug, organization: undefined },
            replace: true,
          })

    const organization = chosen ?? organizations[0]
    if (!organization) throw redirect({ to: '/organizations/new' })
    const opens = OPENS_WITHOUT_PROJECT.test(location.pathname)
    if (!opens || wanted.project || search.organization !== organization.id)
      throw redirect({
        to: opens ? location.pathname : '/projects',
        search: { organization: organization.id, project: undefined, service: undefined },
        replace: true,
      })
  },
  component: AppShell,
})

function AppShell() {
  const sidebarOpen = useUi((s) => s.sidebarOpen)
  const setSidebarOpen = useUi((s) => s.setSidebarOpen)
  const project = useProjectIfAny()
  const worksWithoutData = useMatches({
    select: (matches) => matches.at(-1)?.staticData.worksWithoutData ?? false,
  })
  const waiting = project?.services.length === 0 && !worksWithoutData
  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen}>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        ข้ามไปเนื้อหา
      </a>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <Topbar />
        <div
          id="main"
          className="page-surface mx-auto w-full max-w-[1440px] flex-1 px-4 pt-6 pb-16 sm:px-6 lg:px-8"
        >
          {project?.sample && <SampleBanner project={project} />}
          {waiting ? <FirstTracePage /> : <Outlet />}
        </div>
      </SidebarInset>
      <CommandMenu />
    </SidebarProvider>
  )
}
