import { z } from 'zod'
import { AiSetting } from './ai-setting'
import { DeploySchema } from './deploy'
import { StackFrameSchema } from './trace'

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
    /** จุดที่เกิดในโค้ดของแอป เรียงจากจุดที่พัง ว่างเมื่อแอปไม่ได้ส่ง stack trace มา */
    stack: z.array(StackFrameSchema),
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

/** ข้อความหนึ่งข้อพร้อมหลักฐานที่รองรับ */
const CitedSchema = z.object({ text: z.string(), evidence: z.array(EvidenceIdSchema).min(1) })
export type Cited = z.infer<typeof CitedSchema>

/** คำอธิบายจาก AI ทุกข้อสรุปต้องอ้างหลักฐาน ข้อที่หลักฐานบอกไม่ได้แยกไว้ใน `unknowns` */
export const ExplanationSchema = z.object({
  summary: CitedSchema,
  claims: z.array(CitedSchema).min(1),
  nextSteps: z.array(CitedSchema),
  unknowns: z.array(z.string()),
})
export type Explanation = z.infer<typeof ExplanationSchema>

export const ExplanationStatusSchema = z.enum(['pending', 'ready', 'failed'])

export const IssueExplanationSchema = z.object({
  model: z.string(),
  /** หลักฐานชุดที่ AI ได้เห็น ปัญหาที่เพิ่งพบยังมีหลักฐานเปลี่ยนไปได้ รหัสใน `content` จึงอ้างชุดนี้เท่านั้น */
  evidence: z.array(EvidenceSchema),
  content: ExplanationSchema,
  createdAt: z.number(),
  /** พบหลักฐานเรื่องอื่นเพิ่มหลังจาก AI อธิบายไปแล้ว */
  outdated: z.boolean(),
})
export type IssueExplanation = z.infer<typeof IssueExplanationSchema>

export const ExplanationStateSchema = z.object({
  /** AI ที่จะได้รับหลักฐานเมื่อกดขอ null คือเจ้าของระบบยังไม่ได้เชื่อมต่อ */
  ai: AiSetting.schema.pick({ provider: true, model: true }).nullable(),
  /** ล่าสุดที่ผ่านการตรวจกับหลักฐาน */
  explanation: IssueExplanationSchema.nullable(),
  /** คำขอที่ใหม่กว่า `explanation` ซึ่งยังรออยู่หรือไม่สำเร็จ ของเดิมยังอ่านได้ระหว่างนั้น */
  attempt: z
    .object({
      status: ExplanationStatusSchema.exclude(['ready']),
      model: z.string(),
      error: z.string().nullable(),
      createdAt: z.number(),
    })
    .nullable(),
})
export type ExplanationState = z.infer<typeof ExplanationStateSchema>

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
})
export type Issue = z.infer<typeof IssueSchema>

export const UpdateIssueStatusInputSchema = z.object({ status: IssueStatusSchema })
