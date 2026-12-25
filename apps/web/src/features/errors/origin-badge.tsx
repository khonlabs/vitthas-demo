import type { ErrorGroup } from '@vitthas/contracts'
import { ToneBadge } from '~/components/badges'

/** Errors that are new or came back deserve a look before the ones that have been around for long. */
export function OriginBadge({ group: { status, reopenedAt, suspectDeploy } }: { group: ErrorGroup }) {
  if (status !== 'open' || (!reopenedAt && !suspectDeploy)) return null
  return (
    <ToneBadge tone="critical">
      {reopenedAt ? 'Came back' : 'New'}
      {suspectDeploy && ` after ${suspectDeploy.version}`}
    </ToneBadge>
  )
}
