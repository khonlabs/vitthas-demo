import {
  type ClickHouse,
  compiled,
  type CountedProject,
  healthCheckPattern,
  param,
} from '@vitthas/clickhouse'
import type { AlertCondition } from '@vitthas/contracts'
import { type AlertPoint, alertValue } from '@vitthas/core'
import { type Database, schema } from '@vitthas/postgres'
import { and, eq, gte, or } from 'drizzle-orm'

const { issue } = schema

const MINUTE = 60_000

export type AlertStores = { clickhouse: ClickHouse; postgres: Database }

/** The moments that need a value, each at the start of a minute, including from and to */
type Moments = { from: number; to: number; stepMinutes: number }

export const startOfMinute = (ts: number) => Math.floor(ts / MINUTE) * MINUTE

const momentsOf = ({ from, to, stepMinutes }: Moments) =>
  Array.from(
    { length: Math.floor((to - from) / (stepMinutes * MINUTE)) + 1 },
    (_, index) => from + index * stepMinutes * MINUTE,
  )

type WindowRow = { moment: number; total: number; failures: number; p95: number }

/**
 * The value at a minute covers that minute and the ones before it until the window is full. It reads per-minute stats, so no request is scanned.
 * "All routes" counts requests where they enter the system and leaves out background jobs and health checks, like the numbers on the overview.
 */
const windowsOf = (
  { query }: ClickHouse,
  { id, healthCheckPaths }: CountedProject,
  { routeId, windowMinutes }: AlertCondition,
  { from, to, stepMinutes }: Moments,
) =>
  query.query<WindowRow>(compiled`
    SELECT
      toInt64(moment) * 1000 AS moment,
      sum(minute_total) AS total,
      sum(minute_failures) AS failures,
      quantilesTDigestMerge(0.5, 0.95, 0.99)(minute_duration)[2] AS p95
    FROM (
      SELECT
        toUnixTimestamp(minute) AS at,
        sum(requests) AS minute_total,
        sum(request_stats_1m.failures) AS minute_failures,
        quantilesTDigestMergeState(0.5, 0.95, 0.99)(duration) AS minute_duration
      FROM request_stats_1m
      WHERE project_id = ${param('UUID', id)}
        AND minute > fromUnixTimestamp(${param('Int64', from / 1000 - windowMinutes * 60)})
        AND minute <= fromUnixTimestamp(${param('Int64', to / 1000)})
        AND if(
          ${param('String', routeId ?? '')} = '',
          is_root AND method != 'JOB' AND NOT match(lower(route), ${param('String', healthCheckPattern(healthCheckPaths))}),
          route_id = ${param('String', routeId ?? '')}
        )
      GROUP BY at
    )
    ARRAY JOIN arrayFilter(
      moment -> moment >= at AND moment < at + ${param('UInt32', windowMinutes * 60)},
      range(
        ${param('UInt32', from / 1000)},
        ${param('UInt32', to / 1000 + 1)},
        ${param('UInt32', stepMinutes * 60)}
      )
    ) AS moment
    GROUP BY moment
  `)

/** When a group of errors happened for the first time, or came back after being resolved */
export async function newErrorsSince(
  postgres: Database,
  projectId: string,
  routeId: string | null,
  since: number,
) {
  const start = new Date(since)
  const rows = await postgres
    .select({
      fingerprint: issue.fingerprint,
      title: issue.title,
      firstSeenAt: issue.firstSeenAt,
      reopenedAt: issue.reopenedAt,
    })
    .from(issue)
    .where(
      and(
        eq(issue.projectId, projectId),
        eq(issue.kind, 'error'),
        routeId === null ? undefined : eq(issue.routeId, routeId),
        or(gte(issue.firstSeenAt, start), gte(issue.reopenedAt, start)),
      ),
    )
  return rows
    .flatMap(({ firstSeenAt, reopenedAt, ...error }) =>
      [firstSeenAt, reopenedAt].flatMap((at) => (at && at >= start ? { ...error, at: at.getTime() } : [])),
    )
    .sort((a, b) => a.at - b.at)
}

/** The value of a rule at each moment, oldest first */
export async function measureAlert(
  { clickhouse, postgres }: AlertStores,
  project: CountedProject,
  condition: AlertCondition,
  range: Moments,
): Promise<AlertPoint[]> {
  const { metric, routeId, windowMinutes } = condition
  const moments = momentsOf(range)
  if (metric === 'newError') {
    const windowMs = windowMinutes * MINUTE
    const errors = await newErrorsSince(postgres, project.id, routeId, range.from + MINUTE - windowMs)
    return moments.map((ts) => {
      const end = ts + MINUTE
      return { ts, value: errors.filter(({ at }) => at >= end - windowMs && at < end).length }
    })
  }
  const windows = await windowsOf(clickhouse, project, condition, range)
  const at = new Map(windows.map((row) => [row.moment, row]))
  return moments.map((ts) => {
    const window = at.get(ts)
    return { ts, value: window ? alertValue(metric, window) : null }
  })
}
