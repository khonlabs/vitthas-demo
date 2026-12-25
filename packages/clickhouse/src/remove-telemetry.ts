import type { ClickHouse } from './client'

/** `service_versions` อยู่ท้ายสุดเพราะใช้หาว่ายังมีข้อมูลของโปรเจกต์ไหนเหลือ หยุดกลางคันแล้วจึงทำต่อได้ */
const TABLES = [
  'spans',
  'requests',
  'exceptions',
  'request_stats_1m',
  'error_groups',
  'service_versions',
] as const

/** ลบ telemetry ทั้งหมดของโปรเจกต์ ใช้เมื่อโปรเจกต์ถูกลบไปแล้ว หรือก่อนเตรียมข้อมูลตัวอย่างใหม่ */
export async function removeTelemetry({ client }: ClickHouse, projectIds: string[]) {
  if (projectIds.length === 0) return
  for (const table of TABLES)
    await client.command({
      query: `DELETE FROM ${table} WHERE project_id IN {projectIds: Array(UUID)}`,
      query_params: { projectIds },
    })
}
