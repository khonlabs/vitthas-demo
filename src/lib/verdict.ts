import type { Tone } from '~/components/badges'
import type { RouteCompare } from '~/schemas'

export const VERDICT: Record<RouteCompare['verdict'], { tone: Tone; label: string; order: number }> = {
  errors: { tone: 'critical', label: 'ล้มเหลวเพิ่ม', order: 0 },
  slower: { tone: 'critical', label: 'ช้าลง', order: 1 },
  faster: { tone: 'good', label: 'เร็วขึ้น', order: 2 },
  same: { tone: 'neutral', label: 'ใกล้เคียงเดิม', order: 3 },
  unsure: { tone: 'neutral', label: 'คำขอน้อยเกินสรุป', order: 4 },
}
