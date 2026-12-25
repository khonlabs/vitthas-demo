import type { ClickHouse, CountedProject } from '@vitthas/clickhouse'
import type { Deploy, Evidence, IssueKind, StackFrame } from '@vitthas/contracts'

/** An issue found by a detector. Whether the user has already dealt with it is not known yet. */
export type Finding = {
  /** `error` comes from grouping exceptions, not from a detector */
  kind: Exclude<IssueKind, 'error'>
  /** Stays the same on every run for as long as it is the same issue */
  fingerprint: string
  title: string
  service: string
  routeId: string
  evidence: Evidence[]
  suspect: Deploy | null
  firstSeen: number
  lastSeen: number
}

export type DetectContext = {
  clickhouse: ClickHouse
  project: CountedProject
  /** Deploys of the project, newest first */
  deploys: Deploy[]
  /** Deploys that made things worse. They are checked again days later to see if it is still bad. */
  regressed: ReadonlySet<string>
  /** Requests longer than this are slow, as set by the project */
  slowMs: number
}

/** Detectors read only this period, so checking the same period again gives the same result */
export type Window = { from: number; to: number }

export type Detector = (context: DetectContext, window: Window) => Promise<Finding[]>

/** Enough to see where it failed and who called it */
const FRAMES = 5

/** The part of the stack trace that the user can fix */
export const framesInApp = (stack: StackFrame[]) => stack.filter((frame) => frame.inApp).slice(0, FRAMES)

type WithoutId<T> = T extends { id: string } ? Omit<T, 'id'> : never

/** Assigns ids E1, E2 in the order they should be read */
export const numbered = (evidence: WithoutId<Evidence>[]) =>
  evidence.map((item, index) => ({ id: `E${index + 1}`, ...item })) as Evidence[]
