import { z } from 'zod'
import { DeploySchema } from './deploy'

export const AlertMetricSchema = z.enum(['p95', 'errorRate', 'newError'])
export type AlertMetric = z.infer<typeof AlertMetricSchema>

export const AlertChannelSchema = z.enum(['webhook', 'email'])
export type AlertChannel = z.infer<typeof AlertChannelSchema>

export const AlertEventSchema = z.enum(['firing', 'recovered'])
export type AlertEvent = z.infer<typeof AlertEventSchema>

export const DeliveryStatusSchema = z.enum(['pending', 'sent', 'failed'])

/** Length of the period to evaluate, in minutes */
export const ALERT_WINDOWS = [15, 30, 60] as const

/** The condition of a rule */
export const AlertConditionSchema = z.object({
  metric: AlertMetricSchema,
  /** Null means every route */
  routeId: z.string().nullable(),
  /** ms for p95, percent for errorRate, a number of errors for newError */
  threshold: z.number({ error: 'Enter the limit as a number' }).positive('The limit must be above 0'),
  windowMinutes: z.literal(ALERT_WINDOWS),
})
export type AlertCondition = z.infer<typeof AlertConditionSchema>

/** Where alerts are sent */
export const AlertTargetSchema = z.discriminatedUnion('channel', [
  z.object({
    channel: z.literal('webhook'),
    target: z
      .string()
      .trim()
      .max(2000, 'The URL is longer than 2,000 characters')
      .pipe(z.url({ protocol: /^https?$/, error: 'Enter the full URL, such as https://example.com/hook' })),
  }),
  z.object({
    channel: z.literal('email'),
    target: z.string().trim().pipe(z.email('Enter a valid email, such as dev@example.com')),
  }),
])
export type AlertTarget = z.infer<typeof AlertTargetSchema>

export const AlertInputSchema = AlertConditionSchema.extend({
  name: z
    .string()
    .trim()
    .min(3, 'The name needs at least 3 characters')
    .max(60, 'The name is longer than 60 characters'),
})
  .refine(({ metric, threshold }) => metric !== 'errorRate' || threshold <= 100, {
    path: ['threshold'],
    error: 'The failure rate cannot be above 100%',
  })
  .and(AlertTargetSchema)
export type AlertInput = z.infer<typeof AlertInputSchema>

export const AlertIncidentSchema = z.object({
  /** When the rule started alerting */
  start: z.number(),
  end: z.number().nullable(),
  peak: z.number(),
})
export type AlertIncident = z.infer<typeof AlertIncidentSchema>

/** The latest delivery of the rule. Users need to know when the system alerted but the message never arrived. */
export const AlertDeliverySchema = z.object({
  event: AlertEventSchema,
  status: DeliveryStatusSchema,
  sentAt: z.number().nullable(),
  /** When the next attempt is due. Set only while a delivery has failed and is still being retried. */
  nextAttemptAt: z.number().nullable(),
  /** Why the latest attempt failed */
  error: z.string().nullable(),
})
export type AlertDelivery = z.infer<typeof AlertDeliverySchema>

/**
 * Values over the last 24 hours, for the chart.
 * p95 and errorRate are what the rule sees at `ts`. newError is the count in the period that starts at `ts` and lasts windowMinutes.
 */
const AlertSeriesSchema = z.array(z.object({ ts: z.number(), value: z.number().nullable() }))

export const AlertRuleSchema = AlertConditionSchema.extend({
  id: z.string(),
  name: z.string(),
  channel: AlertChannelSchema,
  target: z.string(),
  enabled: z.boolean(),
  /** The latest value. Null means too few requests to evaluate. */
  current: z.number().nullable(),
  firing: z.boolean(),
  /** Incidents that really alerted in the last 24 hours, newest first */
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
  /** The condition used to evaluate this set */
  condition: AlertConditionSchema,
})
export type AlertPreview = z.infer<typeof AlertPreviewSchema>

/** Channels this system can send to. Webhooks always work, email needs SMTP settings first. */
export const AlertChannelsSchema = z.object({ email: z.boolean() })

/** The facts of one alert, stored when it happened, so every retry sends the same message */
export const AlertNoticeSchema = z.object({
  event: AlertEventSchema,
  /** A message from the send test button. The numbers are examples. */
  test: z.boolean().default(false),
  project: z.object({ slug: z.string(), name: z.string() }),
  rule: AlertConditionSchema.extend({
    name: z.string(),
    /** Such as GET /orders, or null when watching every route */
    route: z.string().nullable(),
  }),
  incident: AlertIncidentSchema,
  /** Deploys shortly before the value went over the limit */
  deploys: z.array(DeploySchema.pick({ service: true, version: true, ts: true })),
  /** The new errors this message is about. Only for newError rules. */
  errors: z.array(z.object({ title: z.string(), fingerprint: z.string() })),
})
export type AlertNotice = z.infer<typeof AlertNoticeSchema>

/** The body sent to the webhook. Receivers use the `webhook-id` header to drop duplicates. */
export const AlertWebhookSchema = AlertNoticeSchema.extend({
  /** Text ready to read */
  text: z.string(),
  /** Null when the system does not know its own address. See PUBLIC_URL. */
  url: z.string().nullable(),
})
export type AlertWebhook = z.infer<typeof AlertWebhookSchema>
