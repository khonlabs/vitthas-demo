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
      // Check the session again, and the `_app` route will lead to the sign-in page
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
        // If the first load fails the page shows the error, but data already on screen stays usable
        throwOnError: (_error, query) => query.state.data === undefined,
      },
    },
  })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    // TanStack Query decides whether preloaded data is still fresh
    defaultPreloadStaleTime: 0,
    defaultPendingMs: 300,
    defaultPendingComponent: PageSkeleton,
    defaultErrorComponent: PageError,
    defaultNotFoundComponent: NotFound,
    scrollRestoration: true,
    // Changing a filter on the same page needs no page transition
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
