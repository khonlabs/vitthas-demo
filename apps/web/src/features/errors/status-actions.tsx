import type { ErrorGroup, IssueStatus } from '@vitthas/contracts'
import { Check, EyeOff, RotateCcw } from 'lucide-react'
import { Button } from '~/components/ui/button'
import { focusHeading } from '~/lib/focus'
import { useErrorStatus } from './use-error-status'

export function StatusActions({ group }: { group: ErrorGroup }) {
  const setStatus = useErrorStatus()
  const change = (status: IssueStatus) => {
    // ปุ่มชุดนี้จะถูกแทนที่ทันที
    focusHeading()
    setStatus(group, status)
  }
  if (group.status !== 'open')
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
