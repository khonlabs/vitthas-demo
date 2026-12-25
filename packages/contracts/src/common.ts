import { LAYERS } from '@vitthas/semantics'
import { z } from 'zod'

/*
 * Every time in the API is in milliseconds. A moment is epoch ms, a duration is ms and may have decimals.
 */

export const LayerSchema = z.enum(LAYERS)
export type Layer = z.infer<typeof LayerSchema>

/** Framework id sent by the adapter. Any value is allowed, so new adapters need no change to the system. */
export const FrameworkSchema = z.string()

/** Total self time of each layer, only for layers that used time */
export const LayerTimesSchema = z.partialRecord(LayerSchema, z.number())
export type LayerTimes = z.infer<typeof LayerTimesSchema>

export const RangeSchema = z.enum(['1h', '6h', '24h'])
export type Range = z.infer<typeof RangeSchema>

/** The time range and service that every page filters by. No service means every service. */
export const ScopeQuerySchema = z.object({
  range: RangeSchema.default('6h'),
  service: z.string().optional(),
})
export type ScopeQuery = z.infer<typeof ScopeQuerySchema>

export const StatsSchema = z.object({
  count: z.number(),
  p50: z.number(),
  p95: z.number(),
  /** A share from 0 to 1 */
  errorRate: z.number(),
})
export type Stats = z.infer<typeof StatsSchema>
