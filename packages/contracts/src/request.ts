import { z } from 'zod'
import { ScopeQuerySchema } from './common'
import { DeploySchema } from './deploy'
import { TraceSummarySchema } from './trace'

export const RequestStatusSchema = z.enum(['ok', '4xx', 'error'])

/** ตัวกรองที่กราฟและรายการใช้ร่วมกัน จึงเป็นคำขอชุดเดียวกันเสมอ */
export const RequestFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: RequestStatusSchema.optional(),
  route: z.string().optional(),
})
export type RequestFilter = z.infer<typeof RequestFilterSchema>

export const TimelineQuerySchema = ScopeQuerySchema.extend(RequestFilterSchema.shape)
export type TimelineQuery = z.infer<typeof TimelineQuerySchema>

export const RequestsQuerySchema = TimelineQuerySchema.extend({
  sort: z.enum(['recent', 'slow']).default('recent'),
  page: z.coerce.number().int().min(1).default(1),
  /** พื้นที่ที่ลากเลือกบนกราฟ: ช่วงเวลาและช่วง latency */
  from: z.coerce.number().optional(),
  to: z.coerce.number().optional(),
  min: z.coerce.number().optional(),
  max: z.coerce.number().optional(),
})
export type RequestsQuery = z.infer<typeof RequestsQuerySchema>

export const RequestsPageSchema = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  items: z.array(TraceSummarySchema),
})
export type RequestsPage = z.infer<typeof RequestsPageSchema>

export const BucketSchema = z.object({
  ts: z.number(),
  count: z.number(),
  errors: z.number(),
  /** null เมื่อช่วงนั้นไม่มีคำขอ */
  p50: z.number().nullable(),
  p95: z.number().nullable(),
})
export type Bucket = z.infer<typeof BucketSchema>

/** สถิติรายช่วงเวลาและ deploy ที่เกิดในช่วงเดียวกัน */
export const TimelineSchema = z.object({
  buckets: z.array(BucketSchema),
  bucketMs: z.number(),
  deploys: z.array(DeploySchema),
})
export type Timeline = z.infer<typeof TimelineSchema>

/** จุดบนกราฟ หนึ่งจุดคือหนึ่งคำขอ เก็บเป็นคอลัมน์เพื่อให้เล็กและวาดได้เร็ว */
export const PointsSchema = z.object({
  /** จำนวนคำขอทั้งหมด มากกว่าจำนวนจุดเมื่อคำขอเยอะเกินกว่าจะวาดได้ครบ */
  total: z.number(),
  routes: z.array(z.string()),
  id: z.array(z.string()),
  ts: z.array(z.number()),
  duration: z.array(z.number()),
  /** ลำดับใน routes */
  route: z.array(z.number()),
  failed: z.array(z.boolean()),
})
export type Points = z.infer<typeof PointsSchema>
