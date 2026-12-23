import { Check, EyeOff, RotateCcw } from 'lucide-react'
import { Button } from '~/components/ui/button'
import type { ErrorGroup } from '~/schemas'
import { useErrorStatus } from './use-error-status'

export function StatusActions({ group }: { group: ErrorGroup }) {
  const setStatus = useErrorStatus()
  if (group.status !== 'open')
    return (
      <Button variant="outline" size="lg" onClick={() => setStatus(group, 'open')}>
        <RotateCcw aria-hidden /> เปิดใหม่
      </Button>
    )
  return (
    <>
      <Button variant="ghost" size="lg" onClick={() => setStatus(group, 'ignored')}>
        <EyeOff aria-hidden /> ไม่ติดตาม
      </Button>
      <Button size="lg" onClick={() => setStatus(group, 'resolved')}>
        <Check aria-hidden /> แก้แล้ว
      </Button>
    </>
  )
}
