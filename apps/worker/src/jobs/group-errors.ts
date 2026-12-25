import { count, instant, rawAs, selectErrorGroups } from '@vitthas/clickhouse'
import type { Deploy, Evidence, StackFrame } from '@vitthas/contracts'
import { listDeployments, schema } from '@vitthas/postgres'
import { eq, min } from 'drizzle-orm'
import { framesInApp } from '../detect/finding'
import { type FoundIssue, saveIssues } from '../issues'
import type { Job, JobContext } from '../job'
import { suspectDeployOf } from '../suspect-deploy'
import { detectDeployments } from './detect-deployments'

const { deployment, issue, project } = schema

const DAY = 24 * 60 * 60_000
/** A longer list makes the statement too long for ClickHouse */
const BATCH = 1000

type ErrorGroup = Awaited<ReturnType<ReturnType<typeof selectErrorGroups>['execute']>>[number]
type SavedIssue = Awaited<ReturnType<typeof savedIssues>>[number]

const keyOf = (...parts: string[]) => parts.join('\n')

const savedIssues = (postgres: JobContext['postgres']) =>
  postgres
    .select({
      projectId: issue.projectId,
      fingerprint: issue.fingerprint,
      status: issue.status,
      firstSeenAt: issue.firstSeenAt,
      lastSeenAt: issue.lastSeenAt,
      resolvedAt: issue.resolvedAt,
      reopenedAt: issue.reopenedAt,
    })
    .from(issue)
    .where(eq(issue.kind, 'error'))

/** Count in the last 24 hours for every group */
async function recentCounts({ query }: JobContext['clickhouse']) {
  const rows = await query
    .table('exceptions')
    .select(['project_id', 'fingerprint', count('total')])
    .where('time', 'gte', instant(Date.now() - DAY))
    .groupBy(['project_id', 'fingerprint'])
    .execute()
  return new Map(rows.map((row) => [keyOf(row.project_id, row.fingerprint), row.total]))
}

/** Stack trace of the latest occurrence in each group */
async function latestStacks({ query }: JobContext['clickhouse'], groups: ErrorGroup[]) {
  const stacks = new Map<string, StackFrame[]>()
  for (let start = 0; start < groups.length; start += BATCH) {
    const batch = groups.slice(start, start + BATCH)
    const rows = await query
      .table('exceptions')
      .select(['project_id', 'fingerprint', rawAs<StackFrame[], 'latest'>('argMax(stack, time)', 'latest')])
      .where(
        'fingerprint',
        'in',
        batch.map((group) => group.fingerprint),
      )
      .where(
        'trace_id',
        'in',
        batch.map((group) => group.latest_occurrence.trace_id),
      )
      .groupBy(['project_id', 'fingerprint'])
      .execute()
    for (const row of rows) stacks.set(keyOf(row.project_id, row.fingerprint), row.latest)
  }
  return stacks
}

/** Finds the suspect deploy of each group, reading the deploy history once per project */
async function suspectFinder(postgres: JobContext['postgres'], projectIds: Set<string>) {
  const [versions, ...deploys] = await Promise.all([
    postgres
      .select({
        projectId: deployment.projectId,
        service: deployment.service,
        environment: deployment.environment,
        since: min(deployment.deployedAt),
      })
      .from(deployment)
      .groupBy(deployment.projectId, deployment.service, deployment.environment),
    ...Array.from(projectIds, async (id) => [id, await listDeployments(postgres, id, {})] as const),
  ])
  const deploysOf = new Map(deploys)
  const watchedSince = new Map(
    versions.map((row) => [keyOf(row.projectId, row.service, row.environment), row.since?.getTime()]),
  )

  return (group: ErrorGroup, saved: SavedIssue | undefined): Deploy | null => {
    // Already decided when it came back
    if (saved?.status !== 'resolved' && saved?.reopenedAt) return null
    const { service } = group.latest_occurrence
    const [occurrence, at] = saved?.resolvedAt
      ? [group.latest_occurrence, group.last_seen]
      : [group.first_occurrence, group.first_seen]
    const absentSince =
      saved?.resolvedAt?.getTime() ??
      watchedSince.get(keyOf(group.project_id, service, occurrence.environment)) ??
      at
    const candidates = (deploysOf.get(group.project_id) ?? []).filter(
      (deploy) => deploy.service === service && deploy.environment === occurrence.environment,
    )
    return suspectDeployOf({ at, version: occurrence.service_version, absentSince }, candidates)
  }
}

type Details = { total: number; stack: StackFrame[]; suspect: Deploy | null }

function issueOf(group: ErrorGroup, { total, stack, suspect }: Details): FoundIssue {
  const { type, message, service, route_id, trace_id, span_name } = group.latest_occurrence
  const evidence: Evidence[] = [
    {
      id: 'E1',
      type: 'exception',
      traceId: trace_id,
      fingerprint: group.fingerprint,
      exceptionType: type,
      message,
      thrownIn: span_name,
      count: total,
      stack: framesInApp(stack),
    },
  ]
  if (suspect) evidence.push({ id: 'E2', type: 'deployment', deploy: suspect })
  return {
    projectId: group.project_id,
    kind: 'error',
    fingerprint: group.fingerprint,
    title: message ? `${type}: ${message.split('\n')[0]}` : type,
    service,
    routeId: route_id || null,
    evidence,
    suspectDeploymentId: suspect?.id ?? null,
    firstSeenAt: new Date(group.first_seen),
    lastSeenAt: new Date(group.last_seen),
  }
}

/** Each group of errors becomes one issue whose status the team can manage */
export const groupErrors: Job = {
  name: 'group-errors',
  everyMs: 10_000,
  async run(context) {
    const { postgres, clickhouse } = context
    const [groups, saved, projects] = await Promise.all([
      selectErrorGroups(clickhouse.query).execute(),
      savedIssues(postgres),
      postgres.select({ id: project.id }).from(project),
    ])
    const savedOf = new Map(saved.map((row) => [keyOf(row.projectId, row.fingerprint), row]))
    // Telemetry of a deleted project stays until it expires
    const existing = new Set(projects.map((row) => row.id))
    const news = groups.filter((group) => {
      const before = savedOf.get(keyOf(group.project_id, group.fingerprint))
      return (
        existing.has(group.project_id) &&
        (!before ||
          group.last_seen > before.lastSeenAt.getTime() ||
          group.first_seen < before.firstSeenAt.getTime())
      )
    })
    if (news.length === 0) return

    // An error in the first request of a new version arrives together with that version. The deploy has to be known first to link them.
    await detectDeployments.run(context)
    const [totals, stacks, suspectOf] = await Promise.all([
      recentCounts(clickhouse),
      latestStacks(clickhouse, news),
      suspectFinder(postgres, new Set(news.map((group) => group.project_id))),
    ])
    await saveIssues(
      postgres,
      news.map((group) => {
        const key = keyOf(group.project_id, group.fingerprint)
        return issueOf(group, {
          total: totals.get(key) ?? 0,
          stack: stacks.get(key) ?? [],
          suspect: suspectOf(group, savedOf.get(key)),
        })
      }),
    )
  },
}
