import { type QueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { type ParsedLocation, redirect } from '@tanstack/react-router'
import { queries } from './queries'

/** The signed-in user. The `_app` route makes sure there is one. */
export const useCurrentUser = () => useSuspenseQuery(queries.session()).data.user!

type RouteEntry = { context: { queryClient: QueryClient }; location: ParsedLocation }

/** For `beforeLoad` of pages that need a sign-in. Comes back to the same page afterwards. */
export async function requireUser({ context, location }: RouteEntry) {
  const { needsSetup, user } = await context.queryClient.ensureQueryData(queries.session())
  if (needsSetup) throw redirect({ to: '/setup' })
  if (!user)
    throw redirect({ to: '/login', search: { next: location.href === '/' ? undefined : location.href } })
}
