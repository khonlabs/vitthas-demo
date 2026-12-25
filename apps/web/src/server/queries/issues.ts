import type { IssueStatus } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { and, eq, type SQL } from 'drizzle-orm'

const { issue } = schema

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
