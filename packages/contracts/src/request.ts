import { z } from 'zod'
import { ScopeQuerySchema } from './common'
import { DeploySchema } from './deploy'
import { TraceSummarySchema } from './trace'

export const RequestStatusSchema = z.enum(['ok', '4xx', 'error'])

/** Filters shared by the chart and the list, so both always show the same requests */
export const RequestFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: RequestStatusSchema.optional(),
  route: z.string().optional(),
})
export type RequestFilter = z.infer<typeof RequestFilterSchema>

export const TimelineQuerySchema = ScopeQuerySchema.extend(RequestFilterSchema.shape)
export type TimelineQuery = z.infer<typeof TimelineQuerySchema>

export const RequestsQuerySchema = TimelineQuerySchema.extend({
  sort: z.enum(['time', 'duration']).default('time'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  /** The area selected on the chart: a time range and a latency range */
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
  /** Null when that period has no requests */
  p50: z.number().nullable(),
  p95: z.number().nullable(),
})
export type Bucket = z.infer<typeof BucketSchema>

/** Stats per period and the deploys that happened in the same time */
export const TimelineSchema = z.object({
  buckets: z.array(BucketSchema),
  bucketMs: z.number(),
  deploys: z.array(DeploySchema),
})
export type Timeline = z.infer<typeof TimelineSchema>

/** Dots on the chart, one per request. Stored as columns to keep them small and quick to draw. */
export const PointsSchema = z.object({
  /** All requests. More than the dots when there are too many to draw. */
  total: z.number(),
  routes: z.array(z.string()),
  id: z.array(z.string()),
  ts: z.array(z.number()),
  duration: z.array(z.number()),
  /** Index in routes */
  route: z.array(z.number()),
  failed: z.array(z.boolean()),
})
export type Points = z.infer<typeof PointsSchema>
