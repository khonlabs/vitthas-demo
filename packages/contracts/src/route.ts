import { z } from 'zod'
import { FrameworkSchema, LayerTimesSchema, StatsSchema } from './common'
import { TraceSummarySchema } from './trace'

export const RouteStatsSchema = StatsSchema.extend({
  id: z.string(),
  method: z.string(),
  path: z.string(),
  service: z.string(),
  framework: FrameworkSchema,
  layers: LayerTimesSchema,
  trend: z.array(z.number().nullable()),
  /** Its requests are not counted anywhere else */
  healthCheck: z.boolean(),
})
export type RouteStats = z.infer<typeof RouteStatsSchema>

export const RouteDetailSchema = z.object({
  route: RouteStatsSchema,
  slowest: z.array(TraceSummarySchema),
  failed: z.array(TraceSummarySchema),
})
export type RouteDetail = z.infer<typeof RouteDetailSchema>

export const OverviewSchema = z.object({
  stats: StatsSchema,
  /** The period before, equally long. Null when the data does not go back far enough. */
  previous: StatsSchema.nullable(),
  /** Received in this period but not counted in anything above or below */
  healthChecks: z.object({ count: z.number(), failures: z.number() }),
  services: z.array(
    StatsSchema.extend({
      service: z.string(),
      framework: FrameworkSchema,
      version: z.string(),
      layers: LayerTimesSchema,
    }),
  ),
})
export type Overview = z.infer<typeof OverviewSchema>
