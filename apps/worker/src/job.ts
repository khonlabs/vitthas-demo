import type { ClickHouse } from '@vitthas/clickhouse'
import type { Database, Settings } from '@vitthas/postgres'
import type { Logger } from '@vitthas/runtime'

export type JobContext = {
  postgres: Database
  clickhouse: ClickHouse
  settings: Settings
  log: Logger
  /** worker กำลังปิด งานที่รอบริการภายนอกต้องหยุดรอ */
  signal: AbortSignal
  /** ที่อยู่ของหน้าเว็บสำหรับใส่ลิงก์ในข้อความแจ้งเตือน */
  publicUrl?: string
}

/**
 * งานเบื้องหลังหนึ่งอย่าง
 * trace มาถึงช้าและ process หยุดกลางคันได้ แต่ละรอบจึงอ่านข้อมูลซ้ำช่วงเดิมได้โดยผลต้องเหมือนเดิม
 */
export type Job = {
  name: string
  everyMs: number
  run(context: JobContext): Promise<void>
}
