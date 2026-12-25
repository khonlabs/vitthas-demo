import type { ClickHouse } from '@vitthas/clickhouse'
import type { Insight } from '@vitthas/contracts'
import { type Database, listDeployments } from '@vitthas/postgres'
import { EmptyFilter } from 'drizzle-orm'
import { routesAfter } from './deploys'

type Stores = { clickhouse: ClickHouse; postgres: Database }
type Selection = { from: number; service?: string }

/**
 * Routes that are still worse than before a deploy in the current range, and that nobody has marked as resolved.
 * The worker decides what is an issue. The numbers are compared live so they match the deploy page.
 */
export async function insightsOf(
  stores: Stores,
  projectId: string,
  { from, service }: Selection,
): Promise<Insight[]> {
  const issues = await stores.postgres.query.issue.findMany({
    columns: { suspectDeploymentId: true, routeId: true, evidence: true },
    where: {
      projectId,
      service: service ?? EmptyFilter,
      kind: { in: ['latency_regression', 'error_rate_regression'] },
      status: 'open',
      lastSeenAt: { gte: new Date(from) },
    },
  })
  const deploys = await listDeployments(stores.postgres, projectId, {
    ids: [...new Set(issues.flatMap((issue) => issue.suspectDeploymentId ?? []))],
  })
  const insights = await Promise.all(
    deploys.map(async (deploy) => {
      const own = issues.filter((issue) => issue.suspectDeploymentId === deploy.id)
      const routes = await routesAfter(stores, projectId, deploy)
      return routes.flatMap((route) => {
        // One route can get slower and fail more at the same time. Show it once, with the effect that hurts users more.
        const evidence = own.filter((issue) => issue.routeId === route.routeId).flatMap((i) => i.evidence)
        // Later requests may show that the reported change only lasted a moment
        const stillWorse = route.verdict === 'errors' || route.verdict === 'slower'
        if (evidence.length === 0 || !stillWorse) return []
        const example = evidence.find((item) => 'traceId' in item)
        return [{ deploy, route, sampleTraceId: example?.traceId ?? null }]
      })
    }),
  )
  return insights.flat()
}
