import type { ClickHouse } from './client'

/** `service_versions` is last because it tells which projects still have data, so an interrupted run can continue */
const TABLES = [
  'spans',
  'requests',
  'exceptions',
  'request_stats_1m',
  'error_groups',
  'service_versions',
] as const

/** Deletes all telemetry of a project, after the project was deleted or before preparing new sample data */
export async function removeTelemetry({ client }: ClickHouse, projectIds: string[]) {
  if (projectIds.length === 0) return
  for (const table of TABLES)
    await client.command({
      query: `DELETE FROM ${table} WHERE project_id IN {projectIds: Array(UUID)}`,
      query_params: { projectIds },
    })
}
