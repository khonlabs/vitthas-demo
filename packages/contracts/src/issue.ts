import { z } from 'zod'
import { DeploySchema } from './deploy'

export const IssueKindSchema = z.enum([
  /** exception ที่ fingerprint เดียวกัน */
  'error',
  /** route ช้าลงหลัง deploy */
  'latency_regression',
  /** route ล้มเหลวบ่อยขึ้นหลัง deploy */
  'error_rate_regression',
  /** query เดียวกันซ้ำหลายครั้งในคำขอเดียว */
  'repeated_query',
  /** เวลาส่วนใหญ่รอบริการภายนอก */
  'slow_dependency',
])
export type IssueKind = z.infer<typeof IssueKindSchema>

export const IssueStatusSchema = z.enum(['open', 'resolved', 'ignored'])
export type IssueStatus = z.infer<typeof IssueStatusSchema>

/** query เดียวกันตั้งแต่กี่ครั้งในขั้นตอนเดียวจึงถือว่าซ้ำ หน้า trace และตัวตรวจจับใช้เกณฑ์เดียวกัน */
export const REPEATED_QUERY_MIN = 5

/** รหัสหลักฐานที่คำอธิบายอ้างถึง เช่น E1 */
const EvidenceIdSchema = z.string().regex(/^E\d+$/)

/**
 * ข้อเท็จจริงที่ตัวตรวจจับวัดได้ เก็บเป็น snapshot จึงยังอ่านได้หลัง telemetry หมดอายุ
 * หน้าจอและ AI ใช้ชุดเดียวกัน AI จึงอ้างได้เฉพาะสิ่งที่ผู้ใช้กดดูต่อได้
 */
export const EvidenceSchema = z.discriminatedUnion('type', [
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('metric'),
    metric: z.enum(['p95', 'error_rate', 'layer_time']),
    label: z.string(),
    unit: z.enum(['ms', 'ratio']),
    before: z.number(),
    after: z.number(),
    sampleSize: z.object({ before: z.number(), after: z.number() }),
  }),
  z.object({ id: EvidenceIdSchema, type: z.literal('deployment'), deploy: DeploySchema }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('span'),
    traceId: z.string(),
    spanId: z.string(),
    label: z.string(),
    durationMs: z.number(),
  }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('repeated_query'),
    traceId: z.string(),
    statement: z.string(),
    count: z.number(),
    totalMs: z.number(),
  }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('exception'),
    traceId: z.string(),
    fingerprint: z.string(),
    exceptionType: z.string(),
    message: z.string(),
    thrownIn: z.string(),
    count: z.number(),
  }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('dependency'),
    /** ปลายทางที่รอ เช่น ชื่อ host */
    target: z.string(),
    /** ค่ากลางของเวลาที่คำขอหนึ่งใช้รอ */
    typicalMs: z.number(),
    /** สัดส่วนของเวลาทั้งคำขอที่หมดไปกับการรอ */
    share: z.number(),
    /** ค่ากลางในช่วงที่ปกติ null คือช้าแบบนี้ตลอดช่วงที่ดู */
    usualMs: z.number().nullable(),
    sampleSize: z.number(),
  }),
])
export type Evidence = z.infer<typeof EvidenceSchema>

/** คำตอบที่บังคับให้ AI ส่งกลับ ข้อสรุปที่ไม่อ้างหลักฐานไม่ผ่าน schema */
export const ExplanationSchema = z.object({
  summary: z.string(),
  claims: z.array(z.object({ text: z.string(), evidence: z.array(EvidenceIdSchema).min(1) })).min(1),
  nextSteps: z.array(z.string()),
})
export type Explanation = z.infer<typeof ExplanationSchema>

export const ExplanationStatusSchema = z.enum(['pending', 'ready', 'failed'])

export const IssueExplanationSchema = z.object({
  status: ExplanationStatusSchema,
  model: z.string(),
  content: ExplanationSchema.nullable(),
  error: z.string().nullable(),
  createdAt: z.number(),
})
export type IssueExplanation = z.infer<typeof IssueExplanationSchema>

export const IssueSchema = z.object({
  id: z.string(),
  kind: IssueKindSchema,
  fingerprint: z.string(),
  title: z.string(),
  status: IssueStatusSchema,
  service: z.string(),
  routeId: z.string().nullable(),
  evidence: z.array(EvidenceSchema),
  suspectDeploy: DeploySchema.nullable(),
  firstSeen: z.number(),
  lastSeen: z.number(),
  /** เวลาที่กลับมาเกิดอีกหลังแก้ไปแล้ว */
  reopenedAt: z.number().nullable(),
  explanation: IssueExplanationSchema.nullable(),
})
export type Issue = z.infer<typeof IssueSchema>

export const UpdateIssueStatusInputSchema = z.object({ status: IssueStatusSchema })
