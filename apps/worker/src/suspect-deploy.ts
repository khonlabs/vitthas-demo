import type { Deploy } from '@vitthas/contracts'

const DAY = 24 * 60 * 60_000

type Appearance = {
  at: number
  /** Empty when the app does not send `service.version` */
  version: string
  /** Since when the system has been watching without seeing this error */
  absentSince: number
}

/**
 * The deploy that probably caused this error. `deploys` are from the same service and environment, newest first.
 *
 * A rare error may have existed before without being seen yet,
 * so a deploy is blamed only when the quiet time watched before it is longer than the wait after it.
 */
export function suspectDeployOf({ at, version, absentSince }: Appearance, deploys: Deploy[]): Deploy | null {
  const deploy = deploys.find((candidate) => (version ? candidate.version === version : candidate.ts <= at))
  if (!deploy) return null
  // CI may report after the new version has started taking requests
  const waited = Math.max(0, at - deploy.ts)
  const absent = deploy.ts - absentSince
  return waited <= DAY && absent > waited ? deploy : null
}
