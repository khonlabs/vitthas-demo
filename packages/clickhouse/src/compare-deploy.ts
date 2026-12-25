import type { Deploy } from '@vitthas/contracts'
import { type CompareWindow, compareWindows, isWorse } from '@vitthas/core'
import type { ClickHouse } from './client'
import { compareSides, type DeployTarget, type Filter, type RouteImpact, sidesOf } from './compare-sides'
import { type CountedProject, healthChecksOf } from './health-checks'
import { compareStretches } from './stretches'

async function compareWithin(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget,
  window: CompareWindow,
  routes?: Filter,
): Promise<RouteImpact[]> {
  const impacts = await compareSides(clickhouse, projectId, deploy, sidesOf(deploy, window), routes)
  const worse = impacts.filter(isWorse)
  if (worse.length === 0) return impacts
  return [
    ...impacts.filter((impact) => !isWorse(impact)),
    ...(await compareStretches(clickhouse, projectId, deploy, window, worse)),
  ]
}

const withoutSpeed = (impact: RouteImpact): RouteImpact => ({
  ...impact,
  latency: 'same',
  later: impact.later && withoutSpeed(impact.later),
})

type CompareOptions = {
  /** Times of every nearby deploy in the project */
  neighbours: number[]
  now: number
}

/**
 * Compares every route through the deployed service between the previous version and the new one.
 * Starts with the period close to the deploy. Only routes with too few requests look at a wider one.
 *
 * Nobody waits for a health check, so its speed says nothing. One that starts to fail is worth knowing, so only that is reported.
 */
export async function compareDeploy(
  clickhouse: ClickHouse,
  project: CountedProject,
  deploy: DeployTarget & Pick<Deploy, 'ts'>,
  options: CompareOptions,
): Promise<RouteImpact[]> {
  const [impacts, healthChecks] = await Promise.all([
    compareRoutes(clickhouse, project.id, deploy, options),
    healthChecksOf(clickhouse, project, { from: deploy.ts }),
  ])
  const isHealthCheck = new Set(healthChecks.map(({ id }) => id))
  return impacts.flatMap((impact) => {
    if (!isHealthCheck.has(impact.routeId)) return [impact]
    const failing = withoutSpeed(impact)
    return failing.errors === 'more' || failing.later?.errors === 'more' ? [failing] : []
  })
}

async function compareRoutes(
  clickhouse: ClickHouse,
  projectId: string,
  deploy: DeployTarget & Pick<Deploy, 'ts'>,
  { neighbours, now }: CompareOptions,
): Promise<RouteImpact[]> {
  const [near, wide] = compareWindows(deploy.ts, neighbours, now)
  const impacts = await compareWithin(clickhouse, projectId, deploy, near!)
  const sure = impacts.filter((impact) => impact.verdict !== 'unsure')
  if (!wide) return impacts
  const others = { is: 'notIn' as const, values: sure.map((impact) => impact.routeId) }
  return [...sure, ...(await compareWithin(clickhouse, projectId, deploy, wide, others))]
}
