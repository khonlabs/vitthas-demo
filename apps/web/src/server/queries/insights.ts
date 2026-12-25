import type { ClickHouse } from '@vitthas/clickhouse'
import type { Insight } from '@vitthas/contracts'
import { type Database, listDeployments } from '@vitthas/postgres'
import { EmptyFilter } from 'drizzle-orm'
import { routesAfter } from './deploys'

type Stores = { clickhouse: ClickHouse; postgres: Database }
type Selection = { from: number; service?: string }

/**
 * route ที่ยังแย่กว่าก่อน deploy ในช่วงที่ดู และยังไม่มีใครบอกว่าแก้แล้ว
 * worker เป็นผู้ตัดสินว่าเป็นปัญหา ส่วนตัวเลขเทียบสดเพื่อให้ตรงกับหน้า deploy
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
        // route เดียวกันอาจทั้งช้าลงและล้มเหลวบ่อยขึ้น แสดงครั้งเดียวด้วยผลที่กระทบผู้ใช้มากกว่า
        const evidence = own.filter((issue) => issue.routeId === route.routeId).flatMap((i) => i.evidence)
        // คำขอที่มาทีหลังอาจทำให้เห็นว่าที่แจ้งไว้เป็นแค่ช่วงสั้น ๆ
        const stillWorse = route.verdict === 'errors' || route.verdict === 'slower'
        if (evidence.length === 0 || !stillWorse) return []
        const example = evidence.find((item) => 'traceId' in item)
        return [{ deploy, route, sampleTraceId: example?.traceId ?? null }]
      })
    }),
  )
  return insights.flat()
}
