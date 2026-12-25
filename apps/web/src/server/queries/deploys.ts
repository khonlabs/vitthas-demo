import { type ClickHouse, compareDeploy, type CountedProject, type RouteImpact } from '@vitthas/clickhouse'
import type { Deploy, DeployDetail, RouteCompare } from '@vitthas/contracts'
import { COMPARE_MS } from '@vitthas/core'
import { type Database, listDeployments } from '@vitthas/postgres'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** Teams look back at this week's deploys, and each one is compared again from telemetry, so the number is limited. */
const LISTED_MS = 7 * DAY
const LISTED = 20

type Stores = { clickhouse: ClickHouse; postgres: Database }

const toRouteCompare = (impact: RouteImpact): RouteCompare => {
  const { routeId, method, path, before, after, verdict, topLayer, topLayerDelta } = impact
  return { routeId, method, path, before, after, verdict, topLayer, topLayerDelta }
}

/** What a deploy did to every route through its service. Computed live, with the same logic the worker uses to raise issues. */
export async function routesAfter(
  { clickhouse, postgres }: Stores,
  project: CountedProject,
  deploy: Deploy,
): Promise<RouteCompare[]> {
  const nearby = await listDeployments(postgres, project.id, { from: deploy.ts - DAY, to: deploy.ts + DAY })
  const impacts = await compareDeploy(clickhouse, project, deploy, {
    neighbours: nearby.map(({ ts }) => ts),
    now: Date.now(),
  })
  return impacts.map(toRouteCompare)
}

/** Errors that started or came back after each deploy. */
async function newErrorsAfter(postgres: Database, projectId: string, deployIds: string[]) {
  const issues = await postgres.query.issue.findMany({
    columns: { suspectDeploymentId: true, evidence: true },
    where: { projectId, kind: 'error', suspectDeploymentId: { in: deployIds } },
    orderBy: { firstSeenAt: 'asc' },
  })
  const byDeploy = Map.groupBy(issues, (issue) => issue.suspectDeploymentId)
  return (deployId: string): DeployDetail['newErrors'] =>
    (byDeploy.get(deployId) ?? []).flatMap(({ evidence }) =>
      evidence.flatMap((item) =>
        item.type === 'exception'
          ? [
              {
                fingerprint: item.fingerprint,
                type: item.exceptionType,
                message: item.message,
                count: item.count,
              },
            ]
          : [],
      ),
    )
}

async function detailsOf(
  stores: Stores,
  project: CountedProject,
  deploys: Deploy[],
): Promise<DeployDetail[]> {
  const newErrorsOf = await newErrorsAfter(
    stores.postgres,
    project.id,
    deploys.map(({ id }) => id),
  )
  return Promise.all(
    deploys.map(async (deploy) => ({
      deploy,
      windowMinutes: COMPARE_MS / MINUTE,
      afterMinutes: Math.min(COMPARE_MS, Date.now() - deploy.ts) / MINUTE,
      routes: await routesAfter(stores, project, deploy),
      newErrors: newErrorsOf(deploy.id),
    })),
  )
}

export async function listDeployDetails(stores: Stores, project: CountedProject, service?: string) {
  const deploys = await listDeployments(stores.postgres, project.id, {
    services: service ? [service] : undefined,
    from: Date.now() - LISTED_MS,
    limit: LISTED,
  })
  return detailsOf(stores, project, deploys)
}

export async function deployDetailOf(stores: Stores, project: CountedProject, id: string) {
  const deploys = await listDeployments(stores.postgres, project.id, { ids: [id] })
  const [detail] = await detailsOf(stores, project, deploys)
  return detail ?? null
}
