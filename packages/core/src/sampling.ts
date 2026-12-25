import type { SampleReason, SamplingPolicy } from '@vitthas/contracts'
import type { AssembledTrace } from './assemble'

/** reason บอกว่าทำไมจึงเก็บ null คือเก็บไว้แค่สรุปของคำขอ */
export type SamplingDecision = { keep: true; reason: SampleReason } | { keep: false; reason: null }

export type DecideSampling = (trace: AssembledTrace, policy: SamplingPolicy) => SamplingDecision

/** เก็บทุก trace นโยบายของแต่ละโปรเจกต์จะมาแทนที่ตรงนี้ */
export const keepEverything: DecideSampling = () => ({ keep: true, reason: 'baseline' })
