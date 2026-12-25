import type { Issue, IssueStatus } from '@vitthas/contracts'
import { type Database, listDeployments, schema } from '@vitthas/postgres'
import { and, EmptyFilter, eq, type SQL } from 'drizzle-orm'

const { issue } = schema

/** มากกว่านี้ผู้ใช้ไล่ดูทีละเรื่องไม่ไหวแล้ว */
const LISTED = 500

type Selection = { id?: string; service?: string }

/** ปัญหาของโปรเจกต์จากที่เจอล่าสุดไปเก่าสุด */
export async function listIssues(
  postgres: Database,
  projectId: string,
  { id, service }: Selection,
): Promise<Issue[]> {
  const rows = await postgres.query.issue.findMany({
    where: { projectId, id: id ?? EmptyFilter, service: service ?? EmptyFilter },
    with: { explanations: { orderBy: { createdAt: 'desc' }, limit: 1 } },
    orderBy: { lastSeenAt: 'desc' },
    limit: LISTED,
  })
  const deploys = await listDeployments(postgres, projectId, {
    ids: [...new Set(rows.flatMap((row) => row.suspectDeploymentId ?? []))],
  })
  const deployOf = new Map(deploys.map((deploy) => [deploy.id, deploy]))
  return rows.map(({ suspectDeploymentId, firstSeenAt, lastSeenAt, explanations: [latest], ...row }) => ({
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
    explanation: latest
      ? {
          status: latest.status,
          model: latest.model,
          content: latest.content,
          error: latest.error,
          createdAt: latest.createdAt.getTime(),
        }
      : null,
  }))
}

type Change = { status: IssueStatus; userId: string }

/** เปลี่ยนสถานะของปัญหาที่ตรงเงื่อนไข ได้ `false` เมื่อโปรเจกต์นี้ไม่มีปัญหานั้น */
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
