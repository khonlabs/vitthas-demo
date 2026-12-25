import { IssueStatusSchema, type Range, RangeSchema, RequestStatusSchema } from '@vitthas/contracts'
import { z } from 'zod'

/* สิ่งที่อยู่ใน URL ค่าที่อ่านไม่ออกถูกตัดทิ้งแทนที่จะทำให้หน้าพัง เพราะผู้ใช้แก้และแชร์ลิงก์เองได้ */

/** ตัวกรองที่ทุกหน้าใช้ร่วมกัน `service` เป็น 'all' หรือชื่อบริการ */
export type Scope = { project: string; range: Range; service: string }

export const ScopeSearchSchema = z.object({
  project: z.string().optional().catch(undefined),
  /** มีเฉพาะเมื่อองค์กรนั้นยังไม่มีโปรเจกต์ ปกติรู้ได้จากโปรเจกต์ */
  organization: z.string().optional().catch(undefined),
  range: RangeSchema.optional().catch(undefined),
  service: z.string().optional().catch(undefined),
})
export type ScopeSearch = z.infer<typeof ScopeSearchSchema>

export const RoutesSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  sort: z.enum(['count', 'p50', 'p95', 'errorRate']).optional().catch(undefined),
})
export type RoutesSearch = z.infer<typeof RoutesSearchSchema>

export const RequestsSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  status: RequestStatusSchema.optional().catch(undefined),
  route: z.string().optional().catch(undefined),
  sort: z.enum(['recent', 'slow']).optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
  /** พื้นที่ที่ลากเลือกบนกราฟ: ช่วงเวลาและช่วง latency */
  from: z.number().optional().catch(undefined),
  to: z.number().optional().catch(undefined),
  min: z.number().optional().catch(undefined),
  max: z.number().optional().catch(undefined),
})
export type RequestsSearch = z.infer<typeof RequestsSearchSchema>

/** หน้าปัญหาและหน้าข้อผิดพลาด */
export const StatusSearchSchema = z.object({
  status: IssueStatusSchema.optional().catch(undefined),
})
