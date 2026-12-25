import { epochMs } from '@vitthas/clickhouse'
import { schema } from '@vitthas/postgres'
import type { Job } from '../job'

const { deployment, project } = schema

/** เห็น `service.version` ที่ไม่เคยเห็นถือว่ามี deploy ทีมที่ไม่ได้ต่อ CI จึงยังเทียบก่อนและหลังได้ */
export const detectDeployments: Job = {
  name: 'detect-deployments',
  everyMs: 15_000,
  async run({ postgres, clickhouse }) {
    // ตารางนี้มีหนึ่งแถวต่อหนึ่งเวอร์ชัน อ่านทั้งหมดทุกรอบจึงถูกกว่าการจำว่าอ่านถึงไหน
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

    // telemetry ของโปรเจกต์ที่ลบไปแล้วยังอยู่จนกว่าจะหมดอายุ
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
