import { z } from 'zod'
import { FrameworkSchema, LayerTimesSchema, StatsSchema } from './common'
import { InsightSchema } from './deploy'
import { TraceSummarySchema } from './trace'

export const RouteStatsSchema = StatsSchema.extend({
  id: z.string(),
  method: z.string(),
  path: z.string(),
  service: z.string(),
  framework: FrameworkSchema,
  layers: LayerTimesSchema,
  trend: z.array(z.number().nullable()),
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
  /** ช่วงก่อนหน้าที่ยาวเท่ากัน null เมื่อข้อมูลย้อนไปไม่ถึง */
  previous: StatsSchema.nullable(),
  insights: z.array(InsightSchema),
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
