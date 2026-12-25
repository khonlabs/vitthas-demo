import { removeTelemetry } from '@vitthas/clickhouse'
import { schema } from '@vitthas/postgres'
import type { Job } from '../job'

/**
 * ลบ telemetry ของโปรเจกต์ที่ไม่มีแล้ว
 * แอปยังส่งเข้ามาได้อีกราว 30 วินาทีหลังลบโปรเจกต์ จึงหาจากข้อมูลที่เหลืออยู่จริงทุกรอบแทนการลบครั้งเดียวตอนกด
 */
export const removeDeletedTelemetry: Job = {
  name: 'remove-deleted-telemetry',
  everyMs: 10 * 60_000,
  async run({ postgres, clickhouse, log }) {
    // อ่าน telemetry ก่อน โปรเจกต์ที่สร้างระหว่างนี้จึงไม่ถูกเข้าใจว่าถูกลบ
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
    log.info('ลบ telemetry ของโปรเจกต์ที่ไม่มีแล้ว', { projects: deleted.length })
  },
}
