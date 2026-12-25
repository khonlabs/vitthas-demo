import { type QueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { type ParsedLocation, redirect } from '@tanstack/react-router'
import { queries } from './queries'

/** ผู้ใช้ที่เข้าสู่ระบบอยู่ route `_app` รับรองแล้วว่ามีเสมอ */
export const useCurrentUser = () => useSuspenseQuery(queries.session()).data.user!

type RouteEntry = { context: { queryClient: QueryClient }; location: ParsedLocation }

/** ใช้ใน `beforeLoad` ของหน้าที่ต้องเข้าสู่ระบบ เข้าแล้วกลับมาหน้าเดิม */
export async function requireUser({ context, location }: RouteEntry) {
  const { needsOwner, user } = await context.queryClient.ensureQueryData(queries.session())
  if (needsOwner) throw redirect({ to: '/setup' })
  if (!user)
    throw redirect({ to: '/login', search: { next: location.href === '/' ? undefined : location.href } })
}
