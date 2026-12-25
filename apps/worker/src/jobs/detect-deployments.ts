import { epochMs } from '@vitthas/clickhouse'
import { schema } from '@vitthas/postgres'
import type { Job } from '../job'

const { deployment, project } = schema

/** A `service.version` never seen before counts as a deploy, so teams without CI reporting still get before and after comparisons */
export const detectDeployments: Job = {
  name: 'detect-deployments',
  everyMs: 15_000,
  async run({ postgres, clickhouse }) {
    // This table has one row per version, so reading all of it every time is cheaper than remembering the position
    const versions = await clickhouse.query
      .table('service_versions')
      .final()
      .select([
        'project_id',
        'service',
        'environment',
        'service_version',
        epochMs('first_seen', 'first_seen_ms'),
      ])
      .where('service_version', 'neq', '')
      .execute()

    // Telemetry of a deleted project stays until it expires
    const projects = new Set((await postgres.select({ id: project.id }).from(project)).map((row) => row.id))
    const rows = versions
      .filter((row) => projects.has(row.project_id))
      .map((row) => ({
        projectId: row.project_id,
        service: row.service,
        environment: row.environment,
        version: row.service_version,
        source: 'detected' as const,
        deployedAt: new Date(row.first_seen_ms),
      }))
    if (rows.length > 0) await postgres.insert(deployment).values(rows).onConflictDoNothing()
  },
}
