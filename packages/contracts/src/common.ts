import { LAYERS } from '@vitthas/semantics'
import { z } from 'zod'

/*
 * เวลาทุกค่าใน API เป็นมิลลิวินาที: จุดเวลาคือ epoch ms ระยะเวลาคือ ms ที่มีทศนิยมได้
 */

export const LayerSchema = z.enum(LAYERS)
export type Layer = z.infer<typeof LayerSchema>

/** รหัสเฟรมเวิร์กที่ adapter ส่งมา ไม่จำกัดชุดเพื่อให้เพิ่ม adapter ใหม่ได้โดยไม่ต้องแก้ระบบ */
export const FrameworkSchema = z.string()

/** self time รวมของแต่ละชั้น มีเฉพาะชั้นที่ใช้เวลาจริง */
export const LayerTimesSchema = z.partialRecord(LayerSchema, z.number())
export type LayerTimes = z.infer<typeof LayerTimesSchema>

export const RangeSchema = z.enum(['1h', '6h', '24h'])
export type Range = z.infer<typeof RangeSchema>

/** ช่วงเวลาและบริการที่ทุกหน้าใช้กรองร่วมกัน ไม่ระบุบริการคือทุกบริการ */
export const ScopeQuerySchema = z.object({
  range: RangeSchema.default('6h'),
  service: z.string().optional(),
})
export type ScopeQuery = z.infer<typeof ScopeQuerySchema>

export const StatsSchema = z.object({
  count: z.number(),
  p50: z.number(),
  p95: z.number(),
  /** สัดส่วน 0 ถึง 1 */
  errorRate: z.number(),
})
export type Stats = z.infer<typeof StatsSchema>
