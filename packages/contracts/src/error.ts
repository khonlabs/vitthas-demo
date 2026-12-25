import { z } from 'zod'
import { LayerSchema } from './common'
import { DeploySchema } from './deploy'
import { IssueStatusSchema } from './issue'
import { StackFrameSchema, TraceSummarySchema } from './trace'

/** ข้อผิดพลาดที่ fingerprint เดียวกัน สถานะมาจาก issue ที่ kind เป็น `error` */
export const ErrorGroupSchema = z.object({
  fingerprint: z.string(),
  type: z.string(),
  message: z.string(),
  service: z.string(),
  layer: LayerSchema,
  native: z.string(),
  thrownIn: z.string(),
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  count: z.number(),
  firstSeen: z.number(),
  lastSeen: z.number(),
  trend: z.array(z.number()),
  status: IssueStatusSchema,
  suspectDeploy: DeploySchema.nullable(),
})
export type ErrorGroup = z.infer<typeof ErrorGroupSchema>

export const ErrorDetailSchema = z.object({
  group: ErrorGroupSchema,
  stack: z.array(StackFrameSchema),
  /** ข้อความดิบที่ต่างกันแต่ถูกยุบมาเป็นกลุ่มเดียว */
  rawMessages: z.array(z.string()),
  fingerprintInput: z.array(z.string()),
  buckets: z.array(z.object({ ts: z.number(), count: z.number() })),
  bucketMs: z.number(),
  traces: z.array(TraceSummarySchema),
})
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>
