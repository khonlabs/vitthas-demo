import { z } from 'zod'

export const SamplingPolicySchema = z.object({
  keepErrors: z.boolean(),
  slowMs: z.number().int().min(50).max(60_000),
  baselinePercent: z.number().min(0).max(100),
})
export type SamplingPolicy = z.infer<typeof SamplingPolicySchema>

/** โปรเจกต์ใหม่เก็บทุก trace ผู้ใช้จึงเห็นข้อมูลครบก่อน แล้วค่อยลดเมื่อปริมาณมากขึ้น */
export const DEFAULT_SAMPLING_POLICY: SamplingPolicy = { keepErrors: true, slowMs: 500, baselinePercent: 100 }

export const SampleReasonSchema = z.enum(['error', 'slow', 'baseline'])
export type SampleReason = z.infer<typeof SampleReasonSchema>

/** ผลย้อนหลังของนโยบายที่ยังไม่ได้บันทึก คำนวณจากคำขอที่เกิดขึ้นจริง */
export const SamplingResultSchema = z.object({
  total: z.number(),
  errors: z.number(),
  slow: z.number(),
  baseline: z.number(),
  dropped: z.number(),
  errorsTotal: z.number(),
  errorsLost: z.number(),
})
export type SamplingResult = z.infer<typeof SamplingResultSchema>
