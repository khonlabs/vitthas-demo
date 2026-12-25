import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRight, CircleCheck, LoaderCircle } from 'lucide-react'
import { useEffect } from 'react'
import { RouteName } from '~/components/badges'
import { buttonVariants } from '~/components/ui/button'
import { queries } from '~/lib/queries'

const POLL_MS = 2_000

/** Waits for the first trace and shows it right away, with nothing to click or reload. */
export function FirstTrace({ project }: { project: string }) {
  const queryClient = useQueryClient()
  const { data, isError } = useQuery({
    ...queries.activity(project),
    refetchInterval: (query) => (query.state.data?.firstTrace ? false : POLL_MS),
    throwOnError: false,
  })
  const trace = data?.firstTrace
  // A project's first service arrives with its first trace, so other pages need a fresh list before they open
  useEffect(() => {
    if (trace) void queryClient.invalidateQueries(queries.projects())
  }, [trace, queryClient])

  return (
    <div role="status" className="rounded-xl border bg-card p-5">
      {trace ? (
        <div className="flex animate-in flex-wrap items-center justify-between gap-4 fade-in slide-in-from-bottom-1">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-semibold">
              <CircleCheck className="size-5 text-good-ink" aria-hidden /> Your first trace is here
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground">
              <RouteName method={trace.method} path={trace.path} /> from {trace.service}
            </p>
          </div>
          <Link
            to="/traces/$traceId"
            params={{ traceId: trace.id }}
            search={{ project }}
            className={buttonVariants({ size: 'lg', className: 'px-4' })}
          >
            Open this trace <ArrowRight aria-hidden />
          </Link>
        </div>
      ) : (
        <p className="flex items-center gap-3">
          <LoaderCircle className="size-5 shrink-0 animate-spin text-primary" aria-hidden />
          {isError
            ? "Can't reach the server. Trying again."
            : 'Waiting for the first trace. This page updates on its own.'}
        </p>
      )}
    </div>
  )
}
