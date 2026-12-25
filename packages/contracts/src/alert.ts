import { z } from 'zod'
import { DeploySchema } from './deploy'

export const AlertMetricSchema = z.enum(['p95', 'errorRate', 'newError'])
export type AlertMetric = z.infer<typeof AlertMetricSchema>

export const AlertChannelSchema = z.enum(['webhook', 'email'])
export type AlertChannel = z.infer<typeof AlertChannelSchema>

export const AlertEventSchema = z.enum(['firing', 'recovered'])
export type AlertEvent = z.infer<typeof AlertEventSchema>

export const DeliveryStatusSchema = z.enum(['pending', 'sent', 'failed'])

/** ความยาวของช่วงที่นำมาประเมิน หน่วยเป็นนาที */
export const ALERT_WINDOWS = [15, 30, 60] as const

/** เงื่อนไขของกฎ */
export const AlertConditionSchema = z.object({
  metric: AlertMetricSchema,
  /** null คือทุก route */
  routeId: z.string().nullable(),
  /** p95 เป็น ms, errorRate เป็นเปอร์เซ็นต์, newError เป็นจำนวนชนิด */
  threshold: z.number({ error: 'ใส่เกณฑ์เป็นตัวเลข' }).positive('เกณฑ์ต้องมากกว่า 0'),
  windowMinutes: z.literal(ALERT_WINDOWS),
})
export type AlertCondition = z.infer<typeof AlertConditionSchema>

/** ปลายทางของการแจ้งเตือน */
export const AlertTargetSchema = z.discriminatedUnion('channel', [
  z.object({
    channel: z.literal('webhook'),
    target: z
      .string()
      .trim()
      .max(2000, 'URL ยาวเกิน 2,000 ตัวอักษร')
      .pipe(z.url({ protocol: /^https?$/, error: 'ใส่ URL ให้ครบ เช่น https://example.com/hook' })),
  }),
  z.object({
    channel: z.literal('email'),
    target: z.string().trim().pipe(z.email('ใส่อีเมลให้ถูกต้อง เช่น dev@example.com')),
  }),
])
export type AlertTarget = z.infer<typeof AlertTargetSchema>

export const AlertInputSchema = AlertConditionSchema.extend({
  name: z.string().trim().min(3, 'ตั้งชื่ออย่างน้อย 3 ตัวอักษร').max(60, 'ชื่อยาวเกิน 60 ตัวอักษร'),
})
  .refine(({ metric, threshold }) => metric !== 'errorRate' || threshold <= 100, {
    path: ['threshold'],
    error: 'อัตราข้อผิดพลาดต้องไม่เกิน 100%',
  })
  .and(AlertTargetSchema)
export type AlertInput = z.infer<typeof AlertInputSchema>

export const AlertIncidentSchema = z.object({
  /** เวลาที่กฎเริ่มแจ้งเตือน */
  start: z.number(),
  end: z.number().nullable(),
  peak: z.number(),
})
export type AlertIncident = z.infer<typeof AlertIncidentSchema>

/** การส่งครั้งล่าสุดของกฎ ผู้ใช้ต้องรู้เมื่อระบบแจ้งเตือนแต่ข้อความไปไม่ถึง */
export const AlertDeliverySchema = z.object({
  event: AlertEventSchema,
  status: DeliveryStatusSchema,
  sentAt: z.number().nullable(),
  /** เวลาที่จะลองส่งครั้งถัดไป มีค่าเฉพาะตอนที่ยังส่งไม่สำเร็จและยังไม่เลิกลอง */
  nextAttemptAt: z.number().nullable(),
  /** สาเหตุที่ส่งไม่สำเร็จครั้งล่าสุด */
  error: z.string().nullable(),
})
export type AlertDelivery = z.infer<typeof AlertDeliverySchema>

/**
 * ค่าย้อนหลัง 24 ชั่วโมงสำหรับวาดกราฟ
 * p95 และ errorRate คือค่าที่กฎเห็น ณ เวลา `ts` ส่วน newError คือจำนวนในช่วงที่เริ่มเมื่อ `ts` และยาวเท่า windowMinutes
 */
const AlertSeriesSchema = z.array(z.object({ ts: z.number(), value: z.number().nullable() }))

export const AlertRuleSchema = AlertConditionSchema.extend({
  id: z.string(),
  name: z.string(),
  channel: AlertChannelSchema,
  target: z.string(),
  enabled: z.boolean(),
  /** ค่าล่าสุด null คือคำขอน้อยเกินกว่าจะประเมิน */
  current: z.number().nullable(),
  firing: z.boolean(),
  /** เหตุการณ์ที่แจ้งเตือนจริงใน 24 ชั่วโมง จากใหม่ไปเก่า */
  incidents: z.array(AlertIncidentSchema),
  series: AlertSeriesSchema,
  delivery: AlertDeliverySchema.nullable(),
})
export type AlertRule = z.infer<typeof AlertRuleSchema>

export const AlertPreviewSchema = AlertRuleSchema.pick({
  current: true,
  firing: true,
  incidents: true,
  series: true,
}).extend({
  /** เงื่อนไขที่ใช้ประเมินชุดนี้ */
  condition: AlertConditionSchema,
})
export type AlertPreview = z.infer<typeof AlertPreviewSchema>

/** ช่องทางที่ระบบนี้ส่งได้ webhook ใช้ได้เสมอ ส่วนอีเมลต้องตั้งค่า SMTP ก่อน */
export const AlertChannelsSchema = z.object({ email: z.boolean() })

/** ข้อเท็จจริงของการแจ้งเตือนหนึ่งครั้ง เก็บไว้ตอนเกิดเหตุ ลองส่งใหม่กี่ครั้งจึงได้ข้อความเดิม */
export const AlertNoticeSchema = z.object({
  event: AlertEventSchema,
  /** ข้อความจากปุ่มส่งทดสอบ ตัวเลขเป็นตัวอย่าง */
  test: z.boolean().default(false),
  project: z.object({ slug: z.string(), name: z.string() }),
  rule: AlertConditionSchema.extend({
    name: z.string(),
    /** เช่น GET /orders หรือ null เมื่อเฝ้าทุก route */
    route: z.string().nullable(),
  }),
  incident: AlertIncidentSchema,
  /** deploy ที่เกิดก่อนเริ่มเกินเกณฑ์ไม่นาน */
  deploys: z.array(DeploySchema.pick({ service: true, version: true, ts: true })),
  /** ข้อผิดพลาดใหม่ที่ข้อความนี้พูดถึง มีเฉพาะกฎชนิด newError */
  errors: z.array(z.object({ title: z.string(), fingerprint: z.string() })),
})
export type AlertNotice = z.infer<typeof AlertNoticeSchema>

/** body ที่ส่งไปยัง webhook ปลายทางใช้ header `webhook-id` กันการรับซ้ำ */
export const AlertWebhookSchema = AlertNoticeSchema.extend({
  /** ข้อความพร้อมอ่าน */
  text: z.string(),
  /** null เมื่อระบบไม่รู้ที่อยู่ของตัวเอง ดู PUBLIC_URL */
  url: z.string().nullable(),
})
export type AlertWebhook = z.infer<typeof AlertWebhookSchema>
