import { type ClickHouse, instant } from '@vitthas/clickhouse'
import type { Deploy } from '@vitthas/contracts'
import { judgeErrors, type Share } from '@vitthas/core'

const DAY = 24 * 60 * 60_000

export type Appearance = {
  at: number
  /** Empty when the app does not send `service.version` */
  version: string
  /** Since when the system has been watching without seeing this problem */
  absentSince: number
}

/** How many requests on the new version had the problem, before it was first seen and from then on */
export type Shares = { atFirst: Share; since: Share }

/**
 * The deploy that this problem may come from. `deploys` are from the same service and environment, newest first.
 *
 * A rare problem may have existed before without being seen yet,
 * so a deploy is considered only when the quiet time watched before it is longer than the wait after it.
 */
export function candidateOf({ at, version, absentSince }: Appearance, deploys: Deploy[]): Deploy | null {
  const deploy = deploys.find((candidate) => (version ? candidate.version === version : candidate.ts <= at))
  if (!deploy) return null
  // CI may report after the new version has started taking requests
  const waited = Math.max(0, at - deploy.ts)
  const absent = deploy.ts - absentSince
  return waited <= DAY && absent > waited ? deploy : null
}

/** The first requests on the new version were fine, too many of them to be luck. So something else started the problem later. */
export const cameLater = ({ atFirst, since }: Shares) => judgeErrors(atFirst, since) === 'more'

/** Requests that certainly ran on the deployed version. An app that sends no version has none. */
export const requestsOn = (
  { query }: ClickHouse,
  projectId: string,
  { service, environment, version, ts }: Deploy,
) =>
  query
    .table('requests')
    .where('project_id', 'eq', projectId)
    .where('start_time', 'gte', instant(ts))
    .where('service', 'eq', service)
    .where('environment', 'eq', environment)
    .where('service_version', 'eq', version)

/** The deploy that probably caused this problem. `sharesOf` is only read for the one deploy it may come from. */
export async function suspectDeployOf(
  appearance: Appearance,
  deploys: Deploy[],
  sharesOf: (deploy: Deploy) => Promise<Shares>,
): Promise<Deploy | null> {
  const deploy = candidateOf(appearance, deploys)
  return deploy && !cameLater(await sharesOf(deploy)) ? deploy : null
}
