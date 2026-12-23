import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  redirect,
  retainSearchParams,
  Scripts,
  useRouter,
} from '@tanstack/react-router'
import { Compass } from 'lucide-react'
import { LazyMotion, MotionConfig } from 'motion/react'
import { type ReactNode, useEffect } from 'react'
import { TextLink } from '~/components/page'
import { AppSidebar } from '~/components/shell/app-sidebar'
import { CommandMenu } from '~/components/shell/command-menu'
import { Topbar } from '~/components/shell/topbar'
import { EmptyState, PageError } from '~/components/states'
import { SidebarInset, SidebarProvider } from '~/components/ui/sidebar'
import { Toaster } from '~/components/ui/sonner'
import { TooltipProvider } from '~/components/ui/tooltip'
import { themeScript, useThemeSync } from '~/hooks/use-theme-sync'
import { focusHeading } from '~/lib/focus'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'
import { ScopeSearchSchema } from '~/schemas'
import { useUi } from '~/stores/ui'
import css from '~/styles.css?url'

/** ตัวขับ animation โหลดแยก หน้าแรกจึงไม่ต้องรอ */
const loadMotion = () => import('~/lib/motion-features').then((m) => m.default)

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  validateSearch: ScopeSearchSchema,
  // ตัวกรองติดไปทุกหน้าโดยลิงก์ไม่ต้องส่งเอง
  search: { middlewares: [retainSearchParams(['project', 'range', 'service'])] },
  loaderDeps: ({ search }) => {
    const { project, service } = scopeOf(search)
    return { project, service }
  },
  loader: async ({ context, deps }) => {
    const projects = await context.queryClient.ensureQueryData(queries.projects())
    const project = projects.find((p) => p.id === deps.project)
    const known = project && (deps.service === 'all' || project.services.some((s) => s.id === deps.service))
    // ลิงก์เก่าที่โปรเจกต์หรือบริการไม่มีแล้ว พาไปภาพรวมแทนหน้าที่ใช้อะไรไม่ได้
    if (!known) throw redirect({ to: '/', search: { project: project?.id, service: undefined } })
  },
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Vitthas' },
      {
        name: 'description',
        content: 'ระบบสังเกตการณ์แบ็กเอนด์ที่เข้าใจโครงสร้างของเฟรมเวิร์กที่คุณใช้',
      },
    ],
    links: [{ rel: 'stylesheet', href: css }],
    scripts: [{ children: themeScript }],
  }),
  shellComponent: Document,
  component: App,
  notFoundComponent: NotFound,
  // shell เองแสดงไม่ได้ ส่วนข้อผิดพลาดของแต่ละหน้าใช้ defaultErrorComponent ใน router
  errorComponent: PageError,
})

function NotFound() {
  useEffect(() => {
    document.title = 'ไม่พบหน้า | Vitthas'
  }, [])
  return (
    <EmptyState
      icon={Compass}
      title={<h1>ไม่พบสิ่งที่คุณเปิด</h1>}
      action={<TextLink to="/">กลับไปหน้าภาพรวม</TextLink>}
    >
      ลิงก์อาจพิมพ์ผิดหรือข้อมูลถูกลบไปแล้ว
    </EmptyState>
  )
}

/** ย้ายโฟกัสไปที่หัวเรื่องเมื่อเปลี่ยนหน้า โปรแกรมอ่านหน้าจอจึงอ่านชื่อหน้าใหม่และ Tab เริ่มที่เนื้อหา */
function useFocusHeading() {
  const router = useRouter()
  useEffect(
    () =>
      router.subscribe('onRendered', ({ pathChanged, fromLocation }) => {
        if (fromLocation && pathChanged) focusHeading()
      }),
    [router],
  )
}

function App() {
  useThemeSync()
  useFocusHeading()
  const sidebarOpen = useUi((s) => s.sidebarOpen)
  const setSidebarOpen = useUi((s) => s.setSidebarOpen)
  return (
    <LazyMotion features={loadMotion} strict>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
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
                <Outlet />
              </div>
            </SidebarInset>
            <CommandMenu />
          </SidebarProvider>
          <Toaster position="bottom-right" containerAriaLabel="การแจ้งเตือน" />
        </TooltipProvider>
      </MotionConfig>
    </LazyMotion>
  )
}

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
