import type { Deploy } from '@vitthas/contracts'
import { and, desc, eq, gte, inArray, isNotNull, lte, or, type SQL, sql } from 'drizzle-orm'
import type { Database } from './client'
import { deployment } from './schema'

type DeployFilter = { ids?: string[]; services?: string[]; from?: number; to?: number; limit?: number }

/** deploy ของโปรเจกต์จากใหม่ไปเก่า พร้อมเวอร์ชันก่อนหน้าของบริการเดียวกัน */
export async function listDeployments(
  db: Database,
  projectId: string,
  { ids, services, from, to, limit }: DeployFilter,
): Promise<Deploy[]> {
  const previousVersion = sql<string | null>`lag(${deployment.version}) over (
    partition by ${deployment.service}, ${deployment.environment} order by ${deployment.deployedAt}
  )`
  // หาเวอร์ชันก่อนหน้าให้ครบก่อนจึงกรองเวลา ไม่อย่างนั้น deploy แรกในช่วงจะไม่มีตัวเทียบ
  const versions = db.$with('versions').as(
    db
      .select({
        id: deployment.id,
        service: deployment.service,
        environment: deployment.environment,
        version: deployment.version,
        previousVersion: previousVersion.as('previous_version'),
        deployedAt: deployment.deployedAt,
        source: deployment.source,
        commit: deployment.commitSha,
        message: deployment.message,
        author: deployment.author,
        filesChanged: deployment.filesChanged,
      })
      .from(deployment)
      .where(eq(deployment.projectId, projectId)),
  )
  const conditions: (SQL | undefined)[] = [
    // เวอร์ชันแรกที่ระบบเห็นเองคือตอนเริ่มต่อเข้ามา ไม่ใช่การ deploy
    or(eq(versions.source, 'reported'), isNotNull(versions.previousVersion)),
    ids && inArray(versions.id, ids),
    services && inArray(versions.service, services),
    from === undefined ? undefined : gte(versions.deployedAt, new Date(from)),
    to === undefined ? undefined : lte(versions.deployedAt, new Date(to)),
  ]
  const rows = await db
    .with(versions)
    .select()
    .from(versions)
    .where(and(...conditions))
    .orderBy(desc(versions.deployedAt))
    .limit(limit ?? ids?.length ?? 100)
  return rows.map(({ deployedAt, ...row }) => ({ ...row, ts: deployedAt.getTime() }))
}
