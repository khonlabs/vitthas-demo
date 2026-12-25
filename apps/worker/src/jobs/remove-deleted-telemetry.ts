import { removeTelemetry } from '@vitthas/clickhouse'
import { schema } from '@vitthas/postgres'
import type { Job } from '../job'

/**
 * Deletes telemetry of projects that no longer exist.
 * Apps can keep sending for about 30 seconds after a project is deleted, so each round looks at what is really left instead of deleting once.
 */
export const removeDeletedTelemetry: Job = {
  name: 'remove-deleted-telemetry',
  everyMs: 10 * 60_000,
  async run({ postgres, clickhouse, log }) {
    // Read telemetry first, so a project created in the meantime is not mistaken for a deleted one
    const stored = await clickhouse.query
      .table('service_versions')
      .select(['project_id'])
      .groupBy('project_id')
      .execute()
    const projects = await postgres.select({ id: schema.project.id }).from(schema.project)
    const existing = new Set(projects.map((row) => row.id))
    const deleted = stored.map((row) => row.project_id).filter((id) => !existing.has(id))
    if (deleted.length === 0) return
    await removeTelemetry(clickhouse, deleted)
    log.info('Deleted telemetry of removed projects', { projects: deleted.length })
  },
}
