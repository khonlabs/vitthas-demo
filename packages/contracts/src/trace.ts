import { z } from 'zod'
import { FrameworkSchema, LayerSchema, LayerTimesSchema } from './common'
import { DeploySchema } from './deploy'

export const StackFrameSchema = z.object({
  fn: z.string(),
  file: z.string(),
  line: z.number(),
  /** โค้ดของแอปเอง ไม่ใช่ของ library หรือ runtime */
  inApp: z.boolean(),
})
export type StackFrame = z.infer<typeof StackFrameSchema>

export const SpanErrorSchema = z.object({
  type: z.string(),
  message: z.string(),
  stack: z.array(StackFrameSchema),
  fingerprint: z.string(),
})
export type SpanError = z.infer<typeof SpanErrorSchema>

export const SpanSchema = z.object({
  id: z.string(),
  parentId: z.string().nullable(),
  service: z.string(),
  framework: FrameworkSchema,
  name: z.string(),
  layer: LayerSchema,
  /** ชื่อที่เฟรมเวิร์กนั้นใช้เรียกเอง เช่น preHandler hook */
  native: z.string(),
  /** นับจากจุดเริ่มของ trace */
  start: z.number(),
  duration: z.number(),
  /** เวลาที่ไม่ได้อยู่ใน span ลูก */
  self: z.number(),
  failed: z.boolean(),
  error: SpanErrorSchema.nullable(),
  attributes: z.record(z.string(), z.string()),
})
export type Span = z.infer<typeof SpanSchema>

/** คำขอหรืองานหนึ่งครั้งที่เริ่ม trace */
export const TraceSummarySchema = z.object({
  id: z.string(),
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  service: z.string(),
  version: z.string(),
  ts: z.number(),
  duration: z.number(),
  /** HTTP status หรือ null เมื่อเป็นงานเบื้องหลัง */
  status: z.number().nullable(),
  failed: z.boolean(),
  layers: LayerTimesSchema,
  fingerprint: z.string().nullable(),
  /** false เมื่อ sampling เก็บไว้แค่สรุป จึงไม่มี waterfall ให้เปิด */
  sampled: z.boolean(),
})
export type TraceSummary = z.infer<typeof TraceSummarySchema>

export const TraceDetailSchema = z.object({
  trace: TraceSummarySchema,
  spans: z.array(SpanSchema),
  /** deploy ล่าสุดก่อนคำขอนี้ ของบริการใดก็ได้ที่คำขอผ่าน */
  deploy: DeploySchema.nullable(),
  routeP50: z.number(),
})
export type TraceDetail = z.infer<typeof TraceDetailSchema>
