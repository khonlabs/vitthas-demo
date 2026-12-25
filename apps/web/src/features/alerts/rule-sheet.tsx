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

/** The button that opens the rule form. Without `rule` it creates a new one. */
export function RuleSheet({ rule, trigger }: { rule?: AlertRule; trigger: ReactElement }) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={trigger} />
      <SheetContent className="w-full! gap-0 sm:max-w-md!">
        <SheetHeader className="p-5">
          <SheetTitle className="text-lg font-semibold">{rule ? 'Edit rule' : 'Create rule'}</SheetTitle>
          <SheetDescription>
            {rule
              ? 'If you change the condition, watching starts over when you save.'
              : 'Change the limit and see right away how often it would alert.'}
          </SheetDescription>
        </SheetHeader>
        <RuleForm rule={rule} onDone={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}
