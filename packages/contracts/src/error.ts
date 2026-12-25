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
  /** จำนวนครั้งใน 24 ชั่วโมงล่าสุด */
  count: z.number(),
  firstSeen: z.number(),
  lastSeen: z.number(),
  trend: z.array(z.number()),
  status: IssueStatusSchema,
  /** เคยแก้แล้วแต่กลับมาเกิดอีกเมื่อไร */
  reopenedAt: z.number().nullable(),
  suspectDeploy: DeploySchema.nullable(),
})
export type ErrorGroup = z.infer<typeof ErrorGroupSchema>

/** สิ่งที่ใช้ตัดสินว่าข้อผิดพลาดสองครั้งเป็นปัญหาเดียวกัน นอกจากชื่อบริการ */
export const GroupingSchema = z.object({
  type: z.string(),
  /** ข้อความที่แทนค่าเฉพาะครั้งแล้ว null เมื่อข้อความขึ้นกับข้อมูลทั้งหมดจนใช้แยกไม่ได้ */
  message: z.string().nullable(),
  /** ฟังก์ชันของแอปที่เกิดเหตุ ตามด้วยผู้เรียกเมื่อเกิดในโค้ดที่ใช้ร่วมกัน */
  place: z.array(z.string()),
  /** ใช้แทนเมื่อโค้ดที่เกิดเหตุไม่มีชื่อฟังก์ชัน */
  route: z.string().nullable(),
})
export type Grouping = z.infer<typeof GroupingSchema>

export const ErrorDetailSchema = z.object({
  group: ErrorGroupSchema,
  /** null ในช่วงไม่กี่วินาทีแรกที่ worker ยังไม่ได้บันทึกเป็นปัญหา */
  issueId: z.string().nullable(),
  stack: z.array(StackFrameSchema),
  /** ข้อความดิบที่ต่างกันแต่ถูกยุบมาเป็นกลุ่มเดียว */
  rawMessages: z.array(z.string()),
  grouping: GroupingSchema,
  buckets: z.array(z.object({ ts: z.number(), count: z.number() })),
  bucketMs: z.number(),
  traces: z.array(TraceSummarySchema),
})
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>
