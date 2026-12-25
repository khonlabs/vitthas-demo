import { NATIVE, type Stage } from '~/lib/frameworks'
import type { Framework, Layer } from '~/schemas'

/** ชั้นที่ชื่อเรียกต่างกันตามเฟรมเวิร์ก */
export const STAGES: { layer: Layer; from: Stage[] }[] = [
  { layer: 'middleware', from: ['middleware', 'interceptor'] },
  { layer: 'guard', from: ['guard'] },
  { layer: 'pipe', from: ['pipe'] },
  { layer: 'handler', from: ['handler'] },
  { layer: 'provider', from: ['provider'] },
  { layer: 'db', from: ['db'] },
]

export const nativeNames = (framework: Framework, from: Stage[]) =>
  [...new Set(from.map((stage) => NATIVE[framework][stage]))].join(', ')
