import type { Issue, IssueStatus } from '@vitthas/contracts'
import { type Database, listDeployments, schema } from '@vitthas/postgres'
import { and, EmptyFilter, eq, type SQL } from 'drizzle-orm'

const { issue } = schema

/** Nobody can go through more than this one by one */
const LISTED = 500

type Selection = { id?: string; service?: string }

/** Issues of a project, most recently seen first */
export async function listIssues(
  postgres: Database,
  projectId: string,
  { id, service }: Selection,
): Promise<Issue[]> {
  const rows = await postgres.query.issue.findMany({
    where: { projectId, id: id ?? EmptyFilter, service: service ?? EmptyFilter },
    orderBy: { lastSeenAt: 'desc' },
    limit: LISTED,
  })
  const deploys = await listDeployments(postgres, projectId, {
    ids: [...new Set(rows.flatMap((row) => row.suspectDeploymentId ?? []))],
  })
  const deployOf = new Map(deploys.map((deploy) => [deploy.id, deploy]))
  return rows.map(({ suspectDeploymentId, firstSeenAt, lastSeenAt, ...row }) => ({
    id: row.id,
    kind: row.kind,
    fingerprint: row.fingerprint,
    title: row.title,
    status: row.status,
    service: row.service,
    routeId: row.routeId,
    evidence: row.evidence,
    suspectDeploy: deployOf.get(suspectDeploymentId ?? '') ?? null,
    firstSeen: firstSeenAt.getTime(),
    lastSeen: lastSeenAt.getTime(),
    reopenedAt: row.reopenedAt?.getTime() ?? null,
  }))
}

type Change = { status: IssueStatus; userId: string }

/** Changes the status of matching issues. Returns `false` when the project has no such issue. */
export async function setIssueStatus(
  postgres: Database,
  projectId: string,
  which: SQL,
  { status, userId }: Change,
) {
  const resolved = status === 'resolved'
  const changed = await postgres
    .update(issue)
    .set({ status, resolvedAt: resolved ? new Date() : null, resolvedBy: resolved ? userId : null })
    .where(and(eq(issue.projectId, projectId), which))
    .returning({ id: issue.id })
  return changed.length > 0
}
