import type { IssueKind } from '@vitthas/contracts'
import type { Expected } from '../incidents/incidents'

/** An issue the system had reported by the end of the run. */
export type Reported = {
  kind: IssueKind
  title: string
  service: string
  /** The service and version of the deploy it blames. */
  blames: { service: string; version: string } | null
  /** When users could first see it. */
  reportedAt: number
}

export type Run = {
  incident: string | null
  /** Share of normal requests whose traces are kept. */
  keptPercent: number
  expected: Expected[]
  incidentAt: number | null
  /** The version that really broke. */
  culprit: { service: string; version: string } | null
  deploys: number
  minutes: number
  reported: Reported[]
}

/** Size of one ClickHouse table. */
export type Storage = { table: string; rows: number; bytes: number }

export type DetectionResults = { runs: Run[]; storage: Storage[] }

export const isSameProblem = (expected: Expected, reported: Pick<Reported, 'kind' | 'service' | 'title'>) =>
  reported.kind === expected.kind &&
  reported.service === expected.service &&
  reported.title.startsWith(expected.errorType ?? `${expected.route} `)

const isBlameRight = ({ culprit }: Run, expected: Expected, { blames }: Reported) =>
  expected.blames
    ? blames?.service === culprit?.service && blames?.version === culprit?.version
    : blames === null

/** Matches what was reported with the answer key. Finding a problem and blaming the right deploy are scored apart. */
export function scoreRun(run: Run) {
  const found = run.expected.map((expected) => {
    const reported = run.reported.find((candidate) => isSameProblem(expected, candidate))
    return { expected, reported, blameRight: reported !== undefined && isBlameRight(run, expected, reported) }
  })
  const matched = new Set(found.map(({ reported }) => reported))
  const others = run.reported.filter((reported) => !matched.has(reported))
  return {
    found,
    wrong: others.filter(({ kind }) => kind !== 'error'),
    /** Nobody planted these, but they did happen, for example while a service restarted for a deploy. */
    otherErrors: others.filter(({ kind }) => kind === 'error'),
  }
}
