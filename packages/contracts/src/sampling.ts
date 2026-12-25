import { z } from 'zod'

export const SamplingPolicySchema = z.object({
  keepErrors: z.boolean(),
  slowMs: z.number().int().min(50).max(60_000),
  baselinePercent: z.number().min(0).max(100),
})
export type SamplingPolicy = z.infer<typeof SamplingPolicySchema>

/** A new project keeps every trace, so users see everything first and reduce it when traffic grows */
export const DEFAULT_SAMPLING_POLICY: SamplingPolicy = { keepErrors: true, slowMs: 500, baselinePercent: 100 }

export const SampleReasonSchema = z.enum(['error', 'slow', 'baseline'])
export type SampleReason = z.infer<typeof SampleReasonSchema>

/** What a policy would have kept before it is saved, calculated from real requests */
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
