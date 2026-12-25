import { type ClickHouse, epochMs, rawAs, selectErrorGroups } from '@vitthas/clickhouse'
import type { ErrorDetail, ErrorGroup, IssueStatus, TraceSummary } from '@vitthas/contracts'
import { groupingOf, routeLabel } from '@vitthas/core'
import { type Database, listDeployments, schema } from '@vitthas/postgres'
import { isLayer } from '@vitthas/semantics'
import { and, eq, inArray, ne } from 'drizzle-orm'
import { SUMMARY, toSummary } from './requests'
import { slotOf, type TimeBuckets, windowOf } from './window'

const { issue } = schema

const HOUR = 60 * 60_000
/** Looks for example messages and traces in this many recent occurrences */
const RECENT = 100
const MESSAGES = 4
const TRACES = 8

type Stores = { clickhouse: ClickHouse; postgres: Database }
type Selection = { service?: string; fingerprint?: string }

/** Hourly, for the 24 hours up to now */
const lastDay = (now = Date.now()): TimeBuckets => ({
  from: now - 24 * HOUR,
  to: now,
  bucketMs: HOUR,
  buckets: 24,
})

const countPerSlot = (window: TimeBuckets) =>
  rawAs<number[], 'counts'>(`countResample(0, ${window.buckets}, 1)(${slotOf('time', window)})`, 'counts')

const sumOf = (counts: number[]) => counts.reduce((sum, value) => sum + value, 0)

/** Groups that still have data to open, most recent first */
async function groupsOf(
  { clickhouse: { query }, postgres }: Stores,
  projectId: string,
  { service, fingerprint }: Selection,
): Promise<ErrorGroup[]> {
  let occurrences = query.table('exceptions').where('project_id', 'eq', projectId)
  if (service) occurrences = occurrences.where('service', 'eq', service)
  if (fingerprint) occurrences = occurrences.where('fingerprint', 'eq', fingerprint)
  let groups = selectErrorGroups(query).where('project_id', 'eq', projectId)
  if (fingerprint) groups = groups.where('fingerprint', 'eq', fingerprint)

  const [counts, details, issues] = await Promise.all([
    occurrences
      .select(['fingerprint', countPerSlot(lastDay())])
      .groupBy('fingerprint')
      .execute(),
    groups.execute(),
    postgres.query.issue.findMany({
      columns: { fingerprint: true, status: true, reopenedAt: true, suspectDeploymentId: true },
      where: { projectId, kind: 'error', ...(fingerprint && { fingerprint }) },
    }),
  ])
  const suspects = issues.flatMap((row) => row.suspectDeploymentId ?? [])
  const deploys = suspects.length > 0 ? await listDeployments(postgres, projectId, { ids: suspects }) : []
  const deployOf = new Map(deploys.map((deploy) => [deploy.id, deploy]))
  const issueOf = new Map(issues.map((row) => [row.fingerprint, row]))
  const trendOf = new Map(counts.map((row) => [row.fingerprint, row.counts]))

  return details
    .flatMap((group) => {
      const trend = trendOf.get(group.fingerprint)
      if (!trend) return []
      const { latest_occurrence: latest } = group
      // A brand new error has no issue until the worker comes around, but it has to be visible right away
      const saved = issueOf.get(group.fingerprint)
      return {
        fingerprint: group.fingerprint,
        type: latest.type,
        message: latest.message,
        service: latest.service,
        layer: isLayer(latest.layer) ? latest.layer : 'provider',
        native: latest.native,
        thrownIn: latest.span_name,
        routeId: latest.route_id,
        method: latest.method,
        path: latest.route,
        count: sumOf(trend),
        firstSeen: group.first_seen,
        lastSeen: group.last_seen,
        trend,
        status: saved?.status ?? 'open',
        reopenedAt: saved?.reopenedAt?.getTime() ?? null,
        suspectDeploy: deployOf.get(saved?.suspectDeploymentId ?? '') ?? null,
      } satisfies ErrorGroup
    })
    .sort((a, b) => b.lastSeen - a.lastSeen)
}

export const listErrors = (stores: Stores, projectId: string, service?: string) =>
  groupsOf(stores, projectId, { service })

/** One trace passes several services. Shows where the request entered the system. */
async function tracesOf({ query }: ClickHouse, projectId: string, ids: string[]): Promise<TraceSummary[]> {
  const rows = await query
    .table('requests')
    .select([...SUMMARY])
    .where('project_id', 'eq', projectId)
    .where('trace_id', 'in', ids)
    .orderBy('is_root', 'DESC')
    .orderBy('start_time')
    .execute()
  const entryOf = Map.groupBy(rows, (row) => row.trace_id)
  return ids.flatMap((id) => entryOf.get(id)?.slice(0, 1).map(toSummary) ?? [])
}

export async function errorDetailOf(
  stores: Stores,
  projectId: string,
  fingerprint: string,
): Promise<ErrorDetail | null> {
  const window = windowOf('24h')
  const occurrences = () =>
    stores.clickhouse.query
      .table('exceptions')
      .where('project_id', 'eq', projectId)
      .where('fingerprint', 'eq', fingerprint)
  const [[group], issue, [timeline], recent] = await Promise.all([
    groupsOf(stores, projectId, { fingerprint }),
    stores.postgres.query.issue.findFirst({
      columns: { id: true },
      where: { projectId, kind: 'error', fingerprint },
    }),
    occurrences()
      .select([countPerSlot(window)])
      .execute(),
    occurrences()
      .select(['trace_id', 'type', 'message', 'method', 'route', 'stack', epochMs('time', 'ts')])
      .orderBy('time', 'DESC')
      .limit(RECENT)
      .execute(),
  ])
  const [latest] = recent
  if (!group || !latest) return null

  const { type, message, stack, method, route } = latest
  const traceIds = [...new Set(recent.map((row) => row.trace_id))].slice(0, TRACES)
  return {
    group,
    issueId: issue?.id ?? null,
    stack,
    rawMessages: [...new Set(recent.map((row) => row.message))].slice(0, MESSAGES),
    grouping: groupingOf({
      type,
      message,
      stack,
      route: route ? routeLabel({ method, path: route }) : null,
    }),
    buckets: timeline!.counts.map((count, slot) => ({ ts: window.from + slot * window.bucketMs, count })),
    bucketMs: window.bucketMs,
    traces: await tracesOf(stores.clickhouse, projectId, traceIds),
  }
}

/** Unresolved errors of these projects, counted the same way as the errors page */
export async function openErrorCounts({ clickhouse, postgres }: Stores, projectIds: string[]) {
  const [groups, closed] = await Promise.all([
    clickhouse.query
      .table('exceptions')
      .select(['project_id', 'fingerprint'])
      .where('project_id', 'in', projectIds)
      .groupBy(['project_id', 'fingerprint'])
      .execute(),
    postgres
      .select({ projectId: issue.projectId, fingerprint: issue.fingerprint })
      .from(issue)
      .where(
        and(
          inArray(issue.projectId, projectIds),
          eq(issue.kind, 'error'),
          ne(issue.status, 'open' satisfies IssueStatus),
        ),
      ),
  ])
  const isClosed = new Set(closed.map((row) => `${row.projectId} ${row.fingerprint}`))
  const open = groups.filter((row) => !isClosed.has(`${row.project_id} ${row.fingerprint}`))
  const byProject = Map.groupBy(open, (row) => row.project_id)
  return (projectId: string) => byProject.get(projectId)?.length ?? 0
}
