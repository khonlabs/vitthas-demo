import type { Issue } from '@vitthas/contracts'
import { Rocket, RotateCcw } from 'lucide-react'
import { TextLink } from '~/components/page'
import { dateTime, time } from '~/lib/format'

/** When this issue started or came back, and which deploy probably caused it. */
export function Origin({
  issue: { suspectDeploy: deploy, firstSeen, reopenedAt },
}: {
  issue: Pick<Issue, 'suspectDeploy' | 'firstSeen' | 'reopenedAt'>
}) {
  if (!deploy && !reopenedAt) return null
  const Icon = deploy ? Rocket : RotateCcw
  return (
    <p className="mb-8 flex items-start gap-3 rounded-xl bg-critical-soft px-4 py-3 text-critical-ink">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {reopenedAt
          ? `Resolved before, but it came back on ${dateTime(reopenedAt)}`
          : `First seen on ${dateTime(firstSeen)}`}
        {deploy && (
          <>
            {' '}
            after{' '}
            <TextLink
              to="/deploys/$deployId"
              params={{ deployId: deploy.id }}
              className="text-inherit underline"
            >
              {deploy.service} {deploy.version}
            </TextLink>{' '}
            was deployed at {time(deploy.ts)}
            {!reopenedAt && ', and never before that'}.
          </>
        )}
      </span>
    </p>
  )
}
