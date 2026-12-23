import { QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { PageError, PageSkeleton } from './components/states'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        // โหลดครั้งแรกไม่สำเร็จให้หน้าแสดงข้อผิดพลาด แต่ถ้ามีข้อมูลเดิมอยู่ก็ใช้ต่อได้
        throwOnError: (_error, query) => query.state.data === undefined,
      },
    },
  })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    // ข้อมูลที่ preload แล้วให้ TanStack Query เป็นคนตัดสินว่ายังใหม่พอหรือไม่
    defaultPreloadStaleTime: 0,
    defaultPendingMs: 300,
    defaultPendingComponent: PageSkeleton,
    defaultErrorComponent: PageError,
    scrollRestoration: true,
    // เปลี่ยนตัวกรองในหน้าเดิมไม่ต้องมี transition ของทั้งหน้า
    defaultViewTransition: { types: ({ pathChanged }) => (pathChanged ? ['page'] : false) },
  })
  setupRouterSsrQueryIntegration({ router, queryClient })
  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
