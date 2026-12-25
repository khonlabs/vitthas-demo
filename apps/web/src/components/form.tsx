import { createFormHook, createFormHookContexts, revalidateLogic } from '@tanstack/react-form'
import { cn } from 'cn'
import { type ComponentProps, type FormEvent, type ReactNode, useId } from 'react'
import { Button } from '~/components/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'

const { fieldContext, formContext, useFieldContext, useFormContext } = createFormHookContexts()

type TextFieldProps = Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  label: string
  hint?: ReactNode
}

function TextField({ label, hint, ...props }: TextFieldProps) {
  const field = useFieldContext<string>()
  const id = useId()
  const [error] = field.state.meta.errors as { message: string }[]
  return (
    <Field data-invalid={!!error} className="gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        {...props}
        id={id}
        name={field.name}
        value={field.state.value}
        onChange={(event) => field.handleChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        className="h-10"
      />
      {error ? (
        <FieldError id={`${id}-note`}>{error.message}</FieldError>
      ) : (
        hint && <FieldDescription id={`${id}-note`}>{hint}</FieldDescription>
      )}
    </Field>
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
  fieldComponents: { TextField },
  formComponents: { FormBody, SubmitButton },
})
export const validateOnSubmit = revalidateLogic()
