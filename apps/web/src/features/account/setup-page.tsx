import { useMutation } from '@tanstack/react-query'
import { SetupInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader } from '~/components/page'
import { api } from '~/lib/api'
import { useSignedIn } from './use-signed-in'

/** The first page after installing: one form, then straight on. */
export function SetupPage() {
  const onSignedIn = useSignedIn()
  const create = useMutation({
    mutationFn: api.setUp,
    onSuccess: () => onSignedIn('/projects/new'),
  })
  const form = useAppForm({
    defaultValues: { name: '', email: '', password: '', organization: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: SetupInputSchema },
    onSubmit: ({ value }) => create.mutateAsync(value).catch(() => {}),
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        title="Welcome to Vitthas"
        note="You are the first one here, so this account will be the admin."
      />
      <form.AppForm>
        <form.FormBody error={create.error} className="space-y-5">
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" autoComplete="name" autoFocus />}
          </form.AppField>
          <form.AppField name="email">
            {(field) => <field.TextField label="Email" type="email" autoComplete="email" />}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label="Password"
                type="password"
                autoComplete="new-password"
                hint="At least 10 characters"
              />
            )}
          </form.AppField>
          <form.AppField name="organization">
            {(field) => (
              <field.TextField
                label="Organization name"
                placeholder="Your team or company"
                autoComplete="organization"
                hint="Holds your projects and the people who work on them. You can rename it later."
              />
            )}
          </form.AppField>
          <form.SubmitButton>Get started</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </div>
  )
}
