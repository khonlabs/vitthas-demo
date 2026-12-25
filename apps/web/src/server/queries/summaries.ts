import type { ProjectSummary, Range } from '@vitthas/contracts'
import type { Context } from '../context'
import { openErrorCounts } from './errors'
import { insightsOf } from './insights'
import { bucketsOf, selectRequests, statsOf } from './requests'
import { windowOf } from './window'

export async function summariesOfProjects(
  { clickhouse, postgres }: Pick<Context, 'clickhouse' | 'postgres'>,
  range: Range,
): Promise<ProjectSummary[]> {
  const window = windowOf(range)
  const [projects, openErrorsOf] = await Promise.all([
    postgres.query.project.findMany({ columns: { id: true, slug: true } }),
    openErrorCounts({ clickhouse, postgres }),
  ])
  return Promise.all(
    projects.map(async ({ id, slug }) => {
      const rows = await selectRequests(clickhouse, id, {}, window)
      const [stats, buckets, insights] = await Promise.all([
        statsOf(rows),
        bucketsOf(rows, window),
        insightsOf({ clickhouse, postgres }, id, window),
      ])
      return {
        slug,
        stats,
        trend: buckets.map((bucket) => bucket.p95),
        openErrors: openErrorsOf(id),
        insights,
      }
    }),
  )
}
