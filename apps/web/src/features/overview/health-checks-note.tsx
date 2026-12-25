import type { Overview } from '@vitthas/contracts'
import { TextLink } from '~/components/page'
import { count, int } from '~/lib/format'

/** Requests that are left out have to be mentioned, or people would trust a total that hides something. */
export function HealthChecksNote({ count: total, failures }: Overview['healthChecks']) {
  if (total === 0) return null
  return (
    <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
      Leaves out{' '}
      <TextLink to="/routes" search={{ show: 'healthChecks' }}>
        {count(total, 'health check')}
      </TextLink>
      {failures > 0 && (
        <>
          , <span className="font-medium text-critical-ink">{int(failures)} of which failed</span>
        </>
      )}
    </p>
  )
}
