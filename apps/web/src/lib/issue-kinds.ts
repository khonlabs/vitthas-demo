import type { IssueKind } from '@vitthas/contracts'
import { Bug, CircleAlert, Hourglass, type LucideIcon, Repeat2, Timer } from 'lucide-react'

type Kind = {
  label: string
  Icon: LucideIcon
  /** What to try next. The errors page has its own details, so it needs no advice here. */
  advice?: string
}

/** The name and advice for each kind of issue, the same on every page. */
export const KINDS: Record<IssueKind, Kind> = {
  error: { label: 'Error', Icon: Bug },
  error_rate_regression: {
    label: 'More failures',
    Icon: CircleAlert,
    advice:
      'Open the most frequent error in the evidence. If it started with a deploy, compare its stack trace with the files that deploy changed.',
  },
  latency_regression: {
    label: 'Slower',
    Icon: Timer,
    advice:
      'Open an example trace at the step that grew. If it started with a deploy, compare the step with the files that deploy changed.',
  },
  repeated_query: {
    label: 'Repeated query',
    Icon: Repeat2,
    advice: 'Fetch all rows with one query, not one row at a time in a loop.',
  },
  slow_dependency: {
    label: 'Waiting on another service',
    Icon: Hourglass,
    advice:
      "Set a shorter timeout, cache the response, or move the call to a background job if users don't need the result.",
  },
}
