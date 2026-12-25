import { count, instant, selectErrorGroups } from '@vitthas/clickhouse'
import type { Deploy, Evidence } from '@vitthas/contracts'
import { listDeployments, schema } from '@vitthas/postgres'
import { eq, min } from 'drizzle-orm'
import { type FoundIssue, saveIssues } from '../issues'
import type { Job, JobContext } from '../job'
import { suspectDeployOf } from '../suspect-deploy'
import { detectDeployments } from './detect-deployments'

const { deployment, issue, project } = schema

const DAY = 24 * 60 * 60_000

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

/** จำนวนครั้งใน 24 ชั่วโมงล่าสุดของทุกกลุ่ม */
async function recentCounts({ query }: JobContext['clickhouse']) {
  const rows = await query
    .table('exceptions')
    .select(['project_id', 'fingerprint', count('total')])
    .where('time', 'gte', instant(Date.now() - DAY))
    .groupBy(['project_id', 'fingerprint'])
    .execute()
  return new Map(rows.map((row) => [keyOf(row.project_id, row.fingerprint), row.total]))
}

/** หา deploy ที่น่าสงสัยของแต่ละกลุ่ม อ่านประวัติ deploy ครั้งเดียวต่อโปรเจกต์ */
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
    // ตัดสินไปแล้วตอนที่กลับมาเกิดซ้ำ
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

function issueOf(group: ErrorGroup, total: number, suspect: Deploy | null): FoundIssue {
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

/** ข้อผิดพลาดแต่ละกลุ่มกลายเป็นปัญหาหนึ่งเรื่องที่ทีมจัดการสถานะได้ */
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
    // telemetry ของโปรเจกต์ที่ลบไปแล้วยังอยู่จนกว่าจะหมดอายุ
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

    // ข้อผิดพลาดในคำขอแรกของเวอร์ชันใหม่มาถึงพร้อมเวอร์ชันนั้น ต้องรู้จัก deploy ก่อนจึงจะโยงกันได้
    await detectDeployments.run(context)
    const [totals, suspectOf] = await Promise.all([
      recentCounts(clickhouse),
      suspectFinder(postgres, new Set(news.map((group) => group.project_id))),
    ])
    await saveIssues(
      postgres,
      news.map((group) => {
        const key = keyOf(group.project_id, group.fingerprint)
        return issueOf(group, totals.get(key) ?? 0, suspectOf(group, savedOf.get(key)))
      }),
    )
  },
}
