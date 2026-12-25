import type { ProjectSummary, Range } from '@vitthas/contracts'
import type { Context } from '../context'
import { openErrorCounts } from './errors'
import { insightsOf } from './insights'
import { bucketsOf, selectRequests, statsOf } from './requests'
import { windowOf } from './window'

export async function summariesOfProjects(
  { clickhouse, postgres }: Pick<Context, 'clickhouse' | 'postgres'>,
  organizationId: string,
  range: Range,
): Promise<ProjectSummary[]> {
  const window = windowOf(range)
  const projects = await postgres.query.project.findMany({
    columns: { id: true, slug: true, healthCheckPaths: true },
    where: { organizationId },
  })
  const openErrorsOf = await openErrorCounts(
    { clickhouse, postgres },
    projects.map(({ id }) => id),
  )
  return Promise.all(
    projects.map(async (project) => {
      const rows = await selectRequests(clickhouse, project, {}, window)
      const [stats, buckets, insights] = await Promise.all([
        statsOf(rows),
        bucketsOf(rows, window),
        insightsOf({ clickhouse, postgres }, project, window),
      ])
      return {
        slug: project.slug,
        stats,
        trend: buckets.map((bucket) => bucket.p95),
        openErrors: openErrorsOf(project.id),
        insights,
      }
    }),
  )
}
