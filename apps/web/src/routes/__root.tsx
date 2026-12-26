import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, HeadContent, Outlet, Scripts, useRouter } from '@tanstack/react-router'
import { LazyMotion, MotionConfig } from 'motion/react'
import { type ReactNode, useEffect } from 'react'
import touchIcon from '~/assets/apple-touch-icon.png?no-inline'
import faviconPng from '~/assets/favicon.png?no-inline'
import favicon from '~/assets/favicon.svg?no-inline'
import { NotFound, PageError } from '~/components/states'
import { Toaster } from '~/components/ui/sonner'
import { TooltipProvider } from '~/components/ui/tooltip'
import { themeScript, useThemeSync } from '~/hooks/use-theme-sync'
import { focusHeading } from '~/lib/focus'
import { timeZoneScript } from '~/lib/time-zone'
import css from '~/styles.css?url'

/** The animation engine loads separately, so the first page doesn't wait for it. */
const loadMotion = () => import('~/lib/motion-features').then((m) => m.default)

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Vitthas' },
      {
        name: 'description',
        content: 'Backend observability that understands the framework you use',
      },
    ],
    links: [
      { rel: 'stylesheet', href: css },
      // For browsers that can't show an SVG here
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: faviconPng },
      { rel: 'icon', type: 'image/svg+xml', href: favicon },
      { rel: 'apple-touch-icon', href: touchIcon },
    ],
    scripts: [{ children: themeScript }, { children: timeZoneScript }],
  }),
  shellComponent: Document,
  component: Root,
  notFoundComponent: NotFound,
  errorComponent: PageError,
})

/** Moves focus to the heading on a page change, so screen readers read the new title and Tab starts at the content. */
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
          <Toaster position="bottom-right" containerAriaLabel="Notifications" />
        </TooltipProvider>
      </MotionConfig>
    </LazyMotion>
  )
}

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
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
