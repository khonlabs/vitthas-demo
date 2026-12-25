import { type ComponentProps, type ReactNode, useState } from 'react'
import { Button } from '~/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'

type ConfirmButtonProps = Omit<ComponentProps<typeof Button>, 'onClick'> & {
  title: string
  /** ผลที่จะเกิดขึ้น เขียนให้ตัดสินใจได้โดยไม่ต้องเดา */
  description: ReactNode
  /** ข้อความบนปุ่มที่ทำจริง บอกสิ่งที่จะเกิด ไม่ใช่ "ตกลง" */
  action: string
  /** ต้องพิมพ์ข้อความนี้ก่อน ใช้กับสิ่งที่ลบแล้วกู้คืนไม่ได้ */
  typeToConfirm?: string
  onConfirm: () => void
}

/** ปุ่มที่ถามก่อนทำสิ่งที่ย้อนกลับไม่ได้ */
export function ConfirmButton({
  title,
  description,
  action,
  typeToConfirm,
  onConfirm,
  ...button
}: ConfirmButtonProps) {
  const [typed, setTyped] = useState('')
  return (
    <Dialog onOpenChange={() => setTyped('')}>
      <DialogTrigger render={<Button {...button} />} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {typeToConfirm && (
          <Field className="gap-1.5">
            <FieldLabel htmlFor="type-to-confirm">พิมพ์ {typeToConfirm} เพื่อยืนยัน</FieldLabel>
            <Input
              id="type-to-confirm"
              autoComplete="off"
              className="h-10"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </Field>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>เก็บไว้</DialogClose>
          <DialogClose
            render={
              <Button
                variant="destructive"
                focusableWhenDisabled
                disabled={!!typeToConfirm && typed.trim() !== typeToConfirm}
                onClick={onConfirm}
              />
            }
          >
            {action}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
