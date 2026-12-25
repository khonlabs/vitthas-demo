import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import { ResetPasswordInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader } from '~/components/page'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useSignedIn } from './use-signed-in'

export function ResetPasswordPage() {
  const { token } = useParams({ from: '/_focus/reset-password/$token' })
  const { data: account } = useSuspenseQuery(queries.passwordReset(token))
  const onSignedIn = useSignedIn()
  const reset = useMutation({
    mutationFn: (input: { password: string }) => api.resetPassword(token, input),
    onSuccess: () => onSignedIn('/'),
  })
  const form = useAppForm({
    defaultValues: { password: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: ResetPasswordInputSchema },
    onSubmit: ({ value }) => reset.mutateAsync(value).catch(() => {}),
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader title="Set a new password" note={`For ${account.name} (${account.email})`} />
      <form.AppForm>
        <form.FormBody error={reset.error} className="space-y-5">
          <input hidden type="email" autoComplete="username" value={account.email} readOnly />
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label="New password"
                type="password"
                autoComplete="new-password"
                hint="At least 10 characters. Other devices will have to sign in again."
                autoFocus
              />
            )}
          </form.AppField>
          <form.SubmitButton>Save and sign in</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </div>
  )
}
