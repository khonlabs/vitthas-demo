import { useQueryErrorResetBoundary, type UseQueryResult } from '@tanstack/react-query'
import { type ErrorComponentProps, useRouter } from '@tanstack/react-router'
import { cn } from 'cn'
import { Compass, Lock, type LucideIcon, Unplug } from 'lucide-react'
import { type ReactNode, useEffect } from 'react'
import { TextLink } from '~/components/page'
import { Button } from '~/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '~/components/ui/empty'
import { Skeleton } from '~/components/ui/skeleton'
import { ApiError, isForbidden } from '~/lib/api-error'

type EmptyStateProps = { icon: LucideIcon; title: ReactNode; children?: ReactNode; action?: ReactNode }

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <Empty className="py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

/** Pages in the menu replace only the content, so the user can still go elsewhere */
export function NotFound() {
  useEffect(() => {
    document.title = 'Page not found | Vitthas'
  }, [])
  return (
    <EmptyState
      icon={Compass}
      title={<h1>We can't find that page</h1>}
      action={<TextLink to="/">Back to overview</TextLink>}
    >
      The link may be mistyped, or the data may have been deleted.
    </EmptyState>
  )
}

/** The page failed to load. The menu is still there, so the user can retry or go elsewhere. */
export function PageError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const { reset } = useQueryErrorResetBoundary()
  if (isForbidden(error))
    return (
      <EmptyState icon={Lock} title={<h1>You don't have access to this page</h1>}>
        {error.message}
      </EmptyState>
    )
  const retry = () => {
    reset()
    void router.invalidate()
  }
  return (
    <EmptyState
      icon={Unplug}
      title={<h1>We can't show this page</h1>}
      action={
        <Button size="lg" onClick={retry}>
          Try again
        </Button>
      }
    >
      {error instanceof ApiError ? error.message : 'Something went wrong on this page.'}
    </EmptyState>
  )
}

/** One part of the page failed to load. The rest still works. */
export function SectionError({ query }: { query: Pick<UseQueryResult, 'error' | 'refetch' | 'isFetching'> }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-5">
      <p>{query.error?.message}</p>
      <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
        Try again
      </Button>
    </div>
  )
}

/** Page outline while waiting for data. Appears after a short delay so fast data does not flicker. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="animate-in space-y-6 fade-in delay-150 fill-mode-both">
      <div className="space-y-2">
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-5 w-120 max-w-full" />
      </div>
      <Skeleton className="h-72 w-full rounded-xl" />
      <div className="space-y-3">
        {[92, 78, 85, 64, 73].map((w) => (
          <Skeleton key={w} className="h-5" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  )
}

/** Fades while new data loads, but the current data stays readable */
export function Stale({
  active,
  className,
  children,
}: {
  active: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      aria-busy={active}
      className={cn('transition-opacity duration-200', active && 'opacity-60', className)}
    >
      {children}
    </div>
  )
}
