import type { IssueStatus } from '@vitthas/contracts'
import { Check, EyeOff, RotateCcw } from 'lucide-react'
import type { MouseEvent } from 'react'
import { type Tone, ToneBadge } from '~/components/badges'
import { Button } from '~/components/ui/button'
import { focusHeading, focusNeighbour } from '~/lib/focus'

export const STATUS_LABEL: Record<IssueStatus, string> = {
  open: 'Open',
  resolved: 'Resolved',
  ignored: 'Ignored',
}

const STATUS_TONE: Record<IssueStatus, Tone> = { open: 'critical', resolved: 'good', ignored: 'neutral' }

export const StatusBadge = ({ status }: { status: IssueStatus }) => (
  <ToneBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</ToneBadge>
)

type StatusProps = { status: IssueStatus; onChange: (status: IssueStatus) => void }

/** The status buttons on a detail page. */
export function StatusActions({ status, onChange }: StatusProps) {
  const change = (next: IssueStatus) => {
    // These buttons are about to be replaced
    focusHeading()
    onChange(next)
  }
  if (status !== 'open')
    return (
      <Button variant="outline" size="lg" onClick={() => change('open')}>
        <RotateCcw aria-hidden /> Reopen
      </Button>
    )
  return (
    <>
      <Button variant="outline" size="lg" onClick={() => change('ignored')}>
        <EyeOff aria-hidden /> Ignore
      </Button>
      <Button size="lg" onClick={() => change('resolved')}>
        <Check aria-hidden /> Mark as resolved
      </Button>
    </>
  )
}

/** The button at the end of a list row. `name` is the title that screen reader users hear. */
export function StatusToggle({ status, name, onChange }: StatusProps & { name: string }) {
  const isOpen = status === 'open'
  const change = (event: MouseEvent<HTMLElement>) => {
    focusNeighbour(event.currentTarget)
    onChange(isOpen ? 'resolved' : 'open')
  }
  return (
    <Button variant="outline" aria-label={isOpen ? `Resolve ${name}` : `Reopen ${name}`} onClick={change}>
      {isOpen ? <Check aria-hidden /> : <RotateCcw aria-hidden />}
      {isOpen ? 'Resolve' : 'Reopen'}
    </Button>
  )
}
