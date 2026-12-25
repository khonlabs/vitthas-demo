import type { ErrorGroup } from '@vitthas/contracts'
import { ToneBadge } from '~/components/badges'

/** ข้อผิดพลาดที่เพิ่งมีหรือกลับมาอีก ควรดูก่อนตัวที่มีอยู่นานแล้ว */
export function OriginBadge({ group: { status, reopenedAt, suspectDeploy } }: { group: ErrorGroup }) {
  if (status !== 'open' || (!reopenedAt && !suspectDeploy)) return null
  return (
    <ToneBadge tone="critical">
      {reopenedAt ? 'กลับมาเกิดซ้ำ' : 'ใหม่'}
      {suspectDeploy && `หลัง ${suspectDeploy.version}`}
    </ToneBadge>
  )
}
