import { createFileRoute, Outlet, redirect, retainSearchParams, useMatches } from '@tanstack/react-router'
import { AppSidebar } from '~/components/shell/app-sidebar'
import { CommandMenu } from '~/components/shell/command-menu'
import { Topbar } from '~/components/shell/topbar'
import { SidebarInset, SidebarProvider } from '~/components/ui/sidebar'
import { FirstTracePage } from '~/features/onboarding/first-trace-page'
import { queries } from '~/lib/queries'
import { scopeOf, useProject } from '~/lib/scope'
import { ScopeSearchSchema } from '~/lib/search'
import { useUi } from '~/stores/ui'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** หน้าที่เปิดได้แม้โปรเจกต์ยังไม่เคยได้รับ trace */
    worksWithoutData?: boolean
  }
}

/** ทุกหน้าที่ต้องเข้าสู่ระบบและดูข้อมูลของโปรเจกต์ใดโปรเจกต์หนึ่ง */
export const Route = createFileRoute('/_app')({
  validateSearch: ScopeSearchSchema,
  // ตัวกรองติดไปทุกหน้าโดยลิงก์ไม่ต้องส่งเอง
  search: { middlewares: [retainSearchParams(['project', 'range', 'service'])] },
  beforeLoad: async ({ context, location }) => {
    const { needsOwner, user } = await context.queryClient.ensureQueryData(queries.session())
    if (needsOwner) throw redirect({ to: '/setup' })
    if (!user)
      throw redirect({ to: '/login', search: { next: location.href === '/' ? undefined : location.href } })
  },
  loaderDeps: ({ search }) => {
    const { project, service } = scopeOf(search)
    return { project, service }
  },
  loader: async ({ context, deps, location }) => {
    const projects = await context.queryClient.ensureQueryData(queries.projects())
    const [first] = projects
    if (!first) throw redirect({ to: '/projects/new' })
    const project = projects.find((p) => p.slug === deps.project)
    // ลิงก์ที่ไม่ระบุโปรเจกต์อยู่หน้าเดิม ส่วนลิงก์เก่าที่โปรเจกต์หรือบริการไม่มีแล้วพาไปภาพรวม
    if (!deps.project)
      throw redirect({
        to: location.pathname,
        search: { ...location.search, project: first.slug },
        replace: true,
      })
    const known = project && (deps.service === 'all' || project.services.some((s) => s.id === deps.service))
    if (!known) throw redirect({ to: '/', search: { project: (project ?? first).slug, service: undefined } })
  },
  component: AppShell,
})

function AppShell() {
  const sidebarOpen = useUi((s) => s.sidebarOpen)
  const setSidebarOpen = useUi((s) => s.setSidebarOpen)
  const hasData = useProject().services.length > 0
  const worksWithoutData = useMatches({
    select: (matches) => matches.at(-1)?.staticData.worksWithoutData ?? false,
  })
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
          {hasData || worksWithoutData ? <Outlet /> : <FirstTracePage />}
        </div>
      </SidebarInset>
      <CommandMenu />
    </SidebarProvider>
  )
}
