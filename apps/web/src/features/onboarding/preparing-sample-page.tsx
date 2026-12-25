import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from '@tanstack/react-router'
import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '~/components/page'
import { queries } from '~/lib/queries'

const POLL_MS = 1_000
/** Usually done in ten to twenty seconds. */
const SLOW_MS = 60_000

/** The problems built into the simulated system in `packages/simulator`. */
const PUZZLES = [
  'When did GET /orders get much slower, and what takes the time?',
  'Which line of code makes POST /orders fail?',
  'Which deploy should be rolled back?',
]

/** Waits until the sample data is ready, then opens it. */
export function PreparingSamplePage() {
  const { project } = useParams({ from: '/_focus/projects/$project/preparing' })
  const navigate = useNavigate()
  const [slow, setSlow] = useState(false)
  const { data, isError } = useQuery({
    ...queries.projects(),
    refetchInterval: POLL_MS,
    throwOnError: false,
  })
  const waiting = data?.find(({ slug }) => slug === project)?.sample === 'preparing'

  useEffect(() => {
    if (!waiting) void navigate({ to: '/', search: { project }, replace: true })
  }, [waiting, project, navigate])

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="mx-auto w-full max-w-md">
      <PageHeader
        title="Preparing the sample store"
        note="Vitthas is loading 24 hours of traces. This takes about 15 seconds."
      />
      <p role="status" className="flex items-center gap-3 rounded-xl border bg-card p-5">
        <LoaderCircle className="size-5 shrink-0 animate-spin text-primary" aria-hidden />
        {isError ? "Can't reach the server. Trying again." : 'This page moves on when the data is ready.'}
      </p>
      {slow && (
        <p className="mt-3 text-[13px] text-muted-foreground">
          This is taking longer than usual. To see why, run{' '}
          <code className="font-mono">docker compose logs worker ingest</code>
        </p>
      )}
      <h2 className="mt-10 font-semibold">Try to answer these three questions</h2>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground marker:text-foreground">
        {PUZZLES.map((puzzle) => (
          <li key={puzzle} className="pl-1">
            {puzzle}
          </li>
        ))}
      </ol>
    </div>
  )
}
