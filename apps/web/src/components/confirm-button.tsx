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
  /** What will happen, clear enough to decide without guessing. */
  description: ReactNode
  /** The button that does it. Names the action, never "OK". */
  action: string
  /** This must be typed first. For deletions that can't be undone. */
  typeToConfirm?: string
  onConfirm: () => void
}

/** A button that asks before doing something that can't be undone. */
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
            <FieldLabel htmlFor="type-to-confirm">Type {typeToConfirm} to confirm</FieldLabel>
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
          <DialogClose render={<Button variant="outline" />}>Keep it</DialogClose>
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
