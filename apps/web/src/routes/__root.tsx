import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, HeadContent, Outlet, Scripts, useRouter } from '@tanstack/react-router'
import { LazyMotion, MotionConfig } from 'motion/react'
import { type ReactNode, useEffect } from 'react'
import { NotFound, PageError } from '~/components/states'
import { Toaster } from '~/components/ui/sonner'
import { TooltipProvider } from '~/components/ui/tooltip'
import { themeScript, useThemeSync } from '~/hooks/use-theme-sync'
import { focusHeading } from '~/lib/focus'
import css from '~/styles.css?url'

/** ตัวขับ animation โหลดแยก หน้าแรกจึงไม่ต้องรอ */
const loadMotion = () => import('~/lib/motion-features').then((m) => m.default)

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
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
  component: Root,
  notFoundComponent: NotFound,
  errorComponent: PageError,
})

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

function Root() {
  useThemeSync()
  useFocusHeading()
  return (
    <LazyMotion features={loadMotion} strict>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <Outlet />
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
