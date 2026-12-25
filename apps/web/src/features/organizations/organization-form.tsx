import { type OrganizationInput, OrganizationInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'

type OrganizationFormProps = {
  /** ชื่อเดิมเมื่อเป็นการเปลี่ยนชื่อ */
  name?: string
  action: string
  error: Error | null
  onSubmit: (input: OrganizationInput) => Promise<unknown>
  wide?: boolean
}

export function OrganizationForm({ name = '', action, error, onSubmit, wide }: OrganizationFormProps) {
  const form = useAppForm({
    defaultValues: { name },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: OrganizationInputSchema },
    onSubmit: ({ value }) => onSubmit(value).catch(() => {}),
  })
  return (
    <form.AppForm>
      <form.FormBody error={error} className="space-y-5">
        <form.AppField name="name">
          {(field) => (
            <field.TextField
              label="ชื่อองค์กร"
              placeholder="เช่น ชื่อทีมหรือบริษัท"
              autoComplete="organization"
              autoFocus={wide}
            />
          )}
        </form.AppField>
        <form.SubmitButton className={wide ? undefined : 'w-auto px-5'}>{action}</form.SubmitButton>
      </form.FormBody>
    </form.AppForm>
  )
}
