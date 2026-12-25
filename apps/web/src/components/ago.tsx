import { useSyncExternalStore } from 'react'
import { MIN } from '~/lib/duration'
import { dateTime } from '~/lib/format'

function ago(ts: number) {
  const m = Math.floor((Date.now() - ts) / MIN)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ago`
  return `${Math.floor(m / (24 * 60))}d ago`
}

function subscribeToClock(notify: () => void) {
  const timer = setInterval(notify, 10_000)
  return () => clearInterval(timer)
}

/**
 * How long ago something happened, kept up to date while the page is open.
 * React Compiler reuses a result until its inputs change, and it can't see that time has passed.
 * So the clock is a store here, and nothing else reads it while rendering.
 */
export function Ago({ ts }: { ts: number }) {
  const text = useSyncExternalStore(
    subscribeToClock,
    () => ago(ts),
    () => ago(ts),
  )
  return (
    // A minute can pass between the server and the browser, so their first texts may differ
    <time dateTime={new Date(ts).toISOString()} title={dateTime(ts)} suppressHydrationWarning>
      {text}
    </time>
  )
}
