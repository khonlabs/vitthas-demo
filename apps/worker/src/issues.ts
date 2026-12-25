import { type Database, schema } from '@vitthas/postgres'
import { type Column, sql } from 'drizzle-orm'

const { issue } = schema

export type FoundIssue = Pick<
  typeof issue.$inferInsert,
  | 'projectId'
  | 'kind'
  | 'fingerprint'
  | 'title'
  | 'service'
  | 'routeId'
  | 'evidence'
  | 'suspectDeploymentId'
  | 'firstSeenAt'
  | 'lastSeenAt'
>

/** PostgreSQL accepts 65,535 parameters per statement */
const BATCH = 1000

const found = (column: Column) => sql`excluded.${sql.identifier(column.name)}`

/** Happened after it was marked as resolved. A late trace of an older event does not reopen it. */
const recurred = sql`(${issue.status} = 'resolved' and ${found(issue.lastSeenAt)} > ${issue.resolvedAt})`

/**
 * At first the evidence still follows the incoming data, then it is frozen.
 * AI explanations cite this evidence, and users must be able to read it after telemetry expires.
 */
const settling = sql`(${recurred} or now() < coalesce(${issue.reopenedAt}, ${issue.createdAt}) + interval '2 hours')`

const whileSettling = (column: Column) => sql`case when ${settling} then ${found(column)} else ${column} end`
const clearedWhenRecurred = (column: Column) => sql`case when ${recurred} then null else ${column} end`

/**
 * Saves the issues found by detectors. Saving the same data again changes nothing.
 * Issues the user ignored stay ignored. Resolved ones reopen when they happen again.
 */
export async function saveIssues(postgres: Database, issues: FoundIssue[]) {
  for (let start = 0; start < issues.length; start += BATCH)
    await postgres
      .insert(issue)
      .values(issues.slice(start, start + BATCH))
      .onConflictDoUpdate({
        target: [issue.projectId, issue.fingerprint],
        // Every expression sees the values from before the update, so the order of the lines does not matter
        set: {
          title: whileSettling(issue.title),
          routeId: whileSettling(issue.routeId),
          evidence: whileSettling(issue.evidence),
          firstSeenAt: sql`least(${issue.firstSeenAt}, ${found(issue.firstSeenAt)})`,
          lastSeenAt: sql`greatest(${issue.lastSeenAt}, ${found(issue.lastSeenAt)})`,
          status: sql`case when ${recurred} then 'open' else ${issue.status} end`,
          reopenedAt: sql`case when ${recurred} then ${found(issue.lastSeenAt)} else ${issue.reopenedAt} end`,
          resolvedAt: clearedWhenRecurred(issue.resolvedAt),
          resolvedBy: clearedWhenRecurred(issue.resolvedBy),
          // The deploy that brought it back is not the one that caused it the first time
          suspectDeploymentId: sql`case when ${recurred} then ${found(issue.suspectDeploymentId)}
            else coalesce(${issue.suspectDeploymentId}, ${found(issue.suspectDeploymentId)}) end`,
        },
      })
}
