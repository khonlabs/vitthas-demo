import { z } from 'zod'

export const AlertMetricSchema = z.enum(['p95', 'errorRate', 'newError'])
export type AlertMetric = z.infer<typeof AlertMetricSchema>

export const AlertChannelSchema = z.enum(['webhook', 'email'])
export type AlertChannel = z.infer<typeof AlertChannelSchema>

/** null คือทุก route */
const RouteTargetSchema = z.string().nullable()

export const AlertInputSchema = z
  .object({
    name: z.string().trim().min(3, 'ตั้งชื่ออย่างน้อย 3 ตัวอักษร').max(60, 'ชื่อยาวเกิน 60 ตัวอักษร'),
    metric: AlertMetricSchema,
    routeId: RouteTargetSchema,
    threshold: z.number({ error: 'ใส่เกณฑ์เป็นตัวเลข' }).positive('เกณฑ์ต้องมากกว่า 0'),
    windowMinutes: z.number().int().positive(),
    channel: AlertChannelSchema,
    target: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    const ok =
      v.channel === 'email' ? z.email().safeParse(v.target).success : z.url().safeParse(v.target).success
    if (!ok)
      ctx.addIssue({
        code: 'custom',
        path: ['target'],
        message:
          v.channel === 'email'
            ? 'ใส่อีเมลให้ถูกต้อง เช่น dev@example.com'
            : 'ใส่ URL ให้ครบ เช่น https://example.com/hook',
      })
    if (v.metric === 'errorRate' && v.threshold > 100)
      ctx.addIssue({ code: 'custom', path: ['threshold'], message: 'อัตราข้อผิดพลาดต้องไม่เกิน 100%' })
  })
export type AlertInput = z.infer<typeof AlertInputSchema>

export const AlertIncidentSchema = z.object({
  /** เวลาที่กฎเริ่มแจ้งเตือน */
  start: z.number(),
  end: z.number().nullable(),
  peak: z.number(),
})

export const AlertRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  metric: AlertMetricSchema,
  routeId: RouteTargetSchema,
  threshold: z.number(),
  windowMinutes: z.number(),
  channel: AlertChannelSchema,
  target: z.string(),
  enabled: z.boolean(),
  current: z.number().nullable(),
  firing: z.boolean(),
  incidents: z.array(AlertIncidentSchema),
  series: z.array(z.object({ ts: z.number(), value: z.number().nullable() })),
})
export type AlertRule = z.infer<typeof AlertRuleSchema>

/** ผลการประเมินย้อนหลังของกฎที่ยังไม่ได้บันทึก */
export const AlertConditionSchema = z.object({
  metric: AlertMetricSchema,
  routeId: RouteTargetSchema,
  threshold: z.number().positive(),
  windowMinutes: z.number().int().positive(),
})
export type AlertCondition = z.infer<typeof AlertConditionSchema>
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
