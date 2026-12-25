import type { AlertRule } from '@vitthas/contracts'
import { type ReactElement, useState } from 'react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '~/components/ui/sheet'
import { RuleForm } from './rule-form'

/** ปุ่มที่เปิดฟอร์มของกฎ ไม่มี `rule` คือสร้างใหม่ */
export function RuleSheet({ rule, trigger }: { rule?: AlertRule; trigger: ReactElement }) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={trigger} />
      <SheetContent className="w-full! gap-0 sm:max-w-md!">
        <SheetHeader className="p-5">
          <SheetTitle className="text-lg font-semibold">{rule ? 'แก้กฎ' : 'สร้างกฎใหม่'}</SheetTitle>
          <SheetDescription>
            {rule ? 'ถ้าเปลี่ยนเงื่อนไข ระบบเริ่มเฝ้าใหม่ตั้งแต่ตอนบันทึก' : 'ปรับเกณฑ์แล้วดูได้ทันทีว่าจะเตือนบ่อยแค่ไหน'}
          </SheetDescription>
        </SheetHeader>
        <RuleForm rule={rule} onDone={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}
