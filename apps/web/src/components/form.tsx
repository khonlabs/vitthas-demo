import { createFormHook, createFormHookContexts, revalidateLogic } from '@tanstack/react-form'
import { cn } from 'cn'
import { type ComponentProps, type FormEvent, type ReactNode, useId } from 'react'
import { Button } from '~/components/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '~/components/ui/input-group'

const { fieldContext, formContext, useFieldContext, useFormContext } = createFormHookContexts()

type FrameProps = { label: string; hint?: ReactNode }

/** ป้าย คำแนะนำ และปัญหาของช่องหนึ่งช่อง ปัญหาแทนที่คำแนะนำ หน้าจอจึงไม่ขยับมาก */
function FieldFrame({ label, hint, children }: FrameProps & { children: (control: object) => ReactNode }) {
  const field = useFieldContext()
  const id = useId()
  const [error] = field.state.meta.errors as { message: string }[]
  return (
    <Field data-invalid={!!error} className="gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children({
        id,
        name: field.name,
        'aria-invalid': !!error,
        'aria-describedby': error || hint ? `${id}-note` : undefined,
      })}
      {error ? (
        <FieldError id={`${id}-note`}>{error.message}</FieldError>
      ) : (
        hint && <FieldDescription id={`${id}-note`}>{hint}</FieldDescription>
      )}
    </Field>
  )
}

type InputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange'>

function TextField({ label, hint, ...props }: FrameProps & InputProps) {
  const field = useFieldContext<string>()
  return (
    <FieldFrame label={label} hint={hint}>
      {(control) => (
        <Input
          {...props}
          {...control}
          value={field.state.value}
          onChange={(event) => field.handleChange(event.target.value)}
          className="h-10"
        />
      )}
    </FieldFrame>
  )
}

/** ช่องที่ยังว่างมีค่าเป็น NaN ซึ่ง schema ไม่รับ */
function NumberField({ label, hint, unit, ...props }: FrameProps & InputProps & { unit?: string }) {
  const field = useFieldContext<number>()
  return (
    <FieldFrame label={label} hint={hint}>
      {(control) => (
        <InputGroup className="h-10">
          <InputGroupInput
            inputMode="decimal"
            {...props}
            {...control}
            type="number"
            value={Number.isNaN(field.state.value) ? '' : field.state.value}
            onChange={(event) => field.handleChange(event.target.valueAsNumber)}
          />
          {unit && (
            <InputGroupAddon align="inline-end">
              <InputGroupText>{unit}</InputGroupText>
            </InputGroupAddon>
          )}
        </InputGroup>
      )}
    </FieldFrame>
  )
}

/** ฟอร์มหนึ่งใบ กด Enter ส่งได้ และบอกปัญหาที่เซิร์ฟเวอร์ตอบกลับเหนือปุ่ม */
function FormBody({
  error,
  className,
  children,
}: {
  error?: Error | null
  className?: string
  children: ReactNode
}) {
  const form = useFormContext()
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const element = event.currentTarget
    void form.handleSubmit().then(() => element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
  }
  return (
    <form noValidate method="post" onSubmit={onSubmit} className={className}>
      {children}
      {error && <FieldError className="rounded-lg bg-critical-soft px-3 py-2">{error.message}</FieldError>}
    </form>
  )
}

function SubmitButton({ className, children }: { className?: string; children: ReactNode }) {
  const form = useFormContext()
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(submitting) => (
        <Button
          type="submit"
          className={cn('h-10 w-full text-[15px]', className)}
          focusableWhenDisabled
          disabled={submitting}
        >
          {children}
        </Button>
      )}
    </form.Subscribe>
  )
}

/** ฟอร์มทุกใบใช้ schema เดียวกับ API ตรวจครั้งแรกตอนกดส่ง หลังจากนั้นตรวจทุกครั้งที่แก้ */
export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField, NumberField },
  formComponents: { FormBody, SubmitButton },
})
export const validateOnSubmit = revalidateLogic()
