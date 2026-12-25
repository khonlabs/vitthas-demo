import { z } from 'zod'
import { FrameworkSchema, LayerSchema, LayerTimesSchema } from './common'
import { DeploySchema } from './deploy'

export const StackFrameSchema = z.object({
  fn: z.string(),
  file: z.string(),
  line: z.number(),
  /** The app's own code, not a library or the runtime */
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
  /** What the framework itself calls it, such as preHandler hook */
  native: z.string(),
  /** Came from a queue. Whoever queued it had moved on, so it is not part of their time. */
  queued: z.boolean(),
  /** Counted from the start of the trace */
  start: z.number(),
  duration: z.number(),
  /** Time not spent in child spans */
  self: z.number(),
  failed: z.boolean(),
  error: SpanErrorSchema.nullable(),
  attributes: z.record(z.string(), z.string()),
})
export type Span = z.infer<typeof SpanSchema>

/** The request or job that started the trace */
export const TraceSummarySchema = z.object({
  id: z.string(),
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  service: z.string(),
  version: z.string(),
  ts: z.number(),
  duration: z.number(),
  /** HTTP status, or null for a background job */
  status: z.number().nullable(),
  failed: z.boolean(),
  layers: LayerTimesSchema,
  fingerprint: z.string().nullable(),
  /** False when sampling kept only a summary, so there is no waterfall to open */
  sampled: z.boolean(),
})
export type TraceSummary = z.infer<typeof TraceSummarySchema>

export const TraceDetailSchema = z.object({
  trace: TraceSummarySchema,
  spans: z.array(SpanSchema),
  /** The latest deploy before this request, of any service it passed through */
  deploy: DeploySchema.nullable(),
  routeP50: z.number(),
})
export type TraceDetail = z.infer<typeof TraceDetailSchema>
