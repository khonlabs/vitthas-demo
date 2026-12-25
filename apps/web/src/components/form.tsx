import { createFormHook, createFormHookContexts, revalidateLogic } from '@tanstack/react-form'
import { cn } from 'cn'
import { type ComponentProps, type FormEvent, type ReactNode, useId } from 'react'
import { Button } from '~/components/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '~/components/ui/input-group'
import { Slider } from '~/components/ui/slider'
import { Textarea } from '~/components/ui/textarea'

const { fieldContext, formContext, useFieldContext, useFormContext } = createFormHookContexts()

type FrameProps = { label: string; hint?: ReactNode }

/** The label, hint and problem of one field. The problem replaces the hint, so the page barely moves. */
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

/** An empty field is NaN, which the schema rejects. */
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

type LinesProps = Omit<ComponentProps<'textarea'>, 'value' | 'onChange'>

/** A list with one item per line. Empty lines stay while typing, so the schema has to drop them. */
function LinesField({ label, hint, className, ...props }: FrameProps & LinesProps) {
  const field = useFieldContext<string[]>()
  return (
    <FieldFrame label={label} hint={hint}>
      {(control) => (
        <Textarea
          {...props}
          {...control}
          value={field.state.value.join('\n')}
          onChange={(event) => field.handleChange(event.target.value.split('\n'))}
          className={cn('font-mono', className)}
        />
      )}
    </FieldFrame>
  )
}

type SliderFieldProps = {
  label: string
  min: number
  max: number
  step?: number
  /** The value as shown next to the label. */
  format: (value: number) => string
  /** The value as a screen reader says it. */
  spoken: (value: number) => string
}

function SliderField({ label, format, spoken, ...range }: SliderFieldProps) {
  const field = useFieldContext<number>()
  return (
    <div>
      <p className="mb-3 flex justify-between gap-4">
        {label} <strong className="font-semibold tabular-nums">{format(field.state.value)}</strong>
      </p>
      <Slider
        {...range}
        aria-label={label}
        valueText={spoken}
        value={[field.state.value]}
        onValueChange={(value) => field.handleChange([value].flat()[0]!)}
      />
    </div>
  )
}

/** One form. Enter submits it, and problems from the server show above the button. */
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

type SubmitButtonProps = { disabled?: boolean; className?: string; children: ReactNode }

function SubmitButton({ disabled, className, children }: SubmitButtonProps) {
  const form = useFormContext()
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(submitting) => (
        <Button
          type="submit"
          className={cn('h-10 w-full text-[15px]', className)}
          focusableWhenDisabled
          disabled={disabled || submitting}
        >
          {children}
        </Button>
      )}
    </form.Subscribe>
  )
}

/** Every form uses the API's schema. It checks on submit first, then on every change. */
export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField, NumberField, LinesField, SliderField },
  formComponents: { FormBody, SubmitButton },
})
export const validateOnSubmit = revalidateLogic()
