import type { Deploy } from '@vitthas/contracts'
import { and, desc, eq, gte, inArray, isNotNull, lte, or, type SQL, sql } from 'drizzle-orm'
import type { Database } from './client'
import { deployment } from './schema'

type DeployFilter = { ids?: string[]; services?: string[]; from?: number; to?: number; limit?: number }

/** Deploys of a project, newest first, with the previous version of the same service */
export async function listDeployments(
  db: Database,
  projectId: string,
  { ids, services, from, to, limit }: DeployFilter,
): Promise<Deploy[]> {
  const previousVersion = sql<string | null>`lag(${deployment.version}) over (
    partition by ${deployment.service}, ${deployment.environment} order by ${deployment.deployedAt}
  )`
  // Find every previous version before filtering by time, or the first deploy in the range would have nothing to compare with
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
    // The first version the system sees is when the app was connected, not a deploy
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
