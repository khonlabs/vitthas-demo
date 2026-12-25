import { QueryCache, QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { NotFound, PageError, PageSkeleton } from './components/states'
import { isSignedOut, isTemporary } from './lib/api-error'
import { queries } from './lib/queries'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // ตรวจ session ใหม่ แล้วให้ route `_app` เป็นคนพาไปหน้าเข้าสู่ระบบ
      onError: (error) => {
        if (!isSignedOut(error)) return
        queryClient.removeQueries(queries.session())
        void router.invalidate()
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        retry: (failures, error) => failures < 2 && isTemporary(error),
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
    defaultNotFoundComponent: NotFound,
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
