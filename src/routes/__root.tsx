import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  redirect,
  retainSearchParams,
  Scripts,
} from '@tanstack/react-router'
import { Compass, Unplug } from 'lucide-react'
import { LazyMotion, MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import { TextLink } from '~/components/page'
import { AppSidebar } from '~/components/shell/app-sidebar'
import { CommandMenu } from '~/components/shell/command-menu'
import { Topbar } from '~/components/shell/topbar'
import { EmptyState } from '~/components/states'
import { Button } from '~/components/ui/button'
import { SidebarInset, SidebarProvider } from '~/components/ui/sidebar'
import { Toaster } from '~/components/ui/sonner'
import { TooltipProvider } from '~/components/ui/tooltip'
import { themeScript, useThemeSync } from '~/hooks/use-theme-sync'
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
  loaderDeps: ({ search }) => ({ project: scopeOf(search).project }),
  loader: async ({ context, deps }) => {
    const projects = await context.queryClient.ensureQueryData(queries.projects())
    // ลิงก์เก่าที่โปรเจคไม่มีแล้ว พาไปโปรเจคเริ่มต้นแทนหน้าที่ใช้อะไรไม่ได้
    if (!projects.some((p) => p.id === deps.project))
      throw redirect({ to: '/', search: { project: undefined } })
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
  notFoundComponent: () => (
    <EmptyState icon={Compass} title="ไม่พบสิ่งที่คุณเปิด" action={<TextLink to="/">กลับไปหน้าภาพรวม</TextLink>}>
      ลิงก์อาจพิมพ์ผิดหรือข้อมูลถูกลบไปแล้ว
    </EmptyState>
  ),
  errorComponent: ({ reset }) => (
    <EmptyState icon={Unplug} title="แสดงหน้านี้ไม่ได้" action={<Button onClick={reset}>ลองอีกครั้ง</Button>}>
      โหลดข้อมูลไม่สำเร็จ
    </EmptyState>
  ),
})

function App() {
  useThemeSync()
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
          <Toaster position="bottom-right" />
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
