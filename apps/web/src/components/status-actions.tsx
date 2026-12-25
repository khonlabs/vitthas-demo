import type { IssueStatus } from '@vitthas/contracts'
import { Check, EyeOff, RotateCcw } from 'lucide-react'
import type { MouseEvent } from 'react'
import { type Tone, ToneBadge } from '~/components/badges'
import { Button } from '~/components/ui/button'
import { focusHeading, focusNeighbour } from '~/lib/focus'

export const STATUS_LABEL: Record<IssueStatus, string> = {
  open: 'ยังไม่แก้',
  resolved: 'แก้แล้ว',
  ignored: 'เลิกติดตาม',
}

const STATUS_TONE: Record<IssueStatus, Tone> = { open: 'critical', resolved: 'good', ignored: 'neutral' }

export const StatusBadge = ({ status }: { status: IssueStatus }) => (
  <ToneBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</ToneBadge>
)

type StatusProps = { status: IssueStatus; onChange: (status: IssueStatus) => void }

/** ปุ่มเปลี่ยนสถานะในหน้ารายละเอียด */
export function StatusActions({ status, onChange }: StatusProps) {
  const change = (next: IssueStatus) => {
    // ปุ่มชุดนี้จะถูกแทนที่ทันที
    focusHeading()
    onChange(next)
  }
  if (status !== 'open')
    return (
      <Button variant="outline" size="lg" onClick={() => change('open')}>
        <RotateCcw aria-hidden /> เปิดใหม่
      </Button>
    )
  return (
    <>
      <Button variant="ghost" size="lg" onClick={() => change('ignored')}>
        <EyeOff aria-hidden /> เลิกติดตาม
      </Button>
      <Button size="lg" onClick={() => change('resolved')}>
        <Check aria-hidden /> ทำเครื่องหมายว่าแก้แล้ว
      </Button>
    </>
  )
}

/** ปุ่มท้ายแถวในรายการ `name` คือชื่อเรื่องที่คนใช้โปรแกรมอ่านหน้าจอได้ยิน */
export function StatusToggle({ status, name, onChange }: StatusProps & { name: string }) {
  const isOpen = status === 'open'
  const change = (event: MouseEvent<HTMLElement>) => {
    focusNeighbour(event.currentTarget)
    onChange(isOpen ? 'resolved' : 'open')
  }
  return (
    <Button
      variant="outline"
      aria-label={isOpen ? `ปิดเรื่อง ${name} ทำเครื่องหมายว่าแก้แล้ว` : `เปิดใหม่ ${name}`}
      onClick={change}
    >
      {isOpen ? <Check aria-hidden /> : <RotateCcw aria-hidden />}
      {isOpen ? 'ปิดเรื่อง' : 'เปิดใหม่'}
    </Button>
  )
}
