import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { Send } from 'lucide-react'
import { Button } from '~/components/ui/button'

type SendTestProps = {
  /** ไม่มีเมื่อค่าที่กรอกยังใช้ส่งไม่ได้ */
  send: (() => Promise<unknown>) | undefined
  /** สิ่งที่ควรทำต่อเมื่อส่งแล้ว เช่น ไปดูที่ปลายทาง */
  sent: string
}

/**
 * ส่งข้อความตัวอย่างให้รู้ว่าถึงจริงก่อนเกิดเหตุ
 * ใส่ `key` ตามค่าที่ใช้ส่ง ผลของค่าเดิมจะได้ไม่ค้างหลังแก้
 */
export function SendTest({ send, sent }: SendTestProps) {
  const test = useMutation({ mutationFn: send })
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        type="button"
        variant="outline"
        size="lg"
        focusableWhenDisabled
        disabled={!send || test.isPending}
        onClick={() => test.mutate()}
      >
        <Send aria-hidden /> {test.isPending ? 'กำลังส่ง' : 'ส่งทดสอบ'}
      </Button>
      <p role="status" className={cn('min-w-0 text-[13px]', test.isError && 'text-destructive')}>
        {test.error?.message ?? (test.isSuccess && sent)}
      </p>
    </div>
  )
}
