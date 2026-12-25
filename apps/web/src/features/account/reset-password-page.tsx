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
      <PageHeader title="ตั้งรหัสผ่านใหม่" note={`สำหรับ ${account.name} (${account.email})`} />
      <form.AppForm>
        <form.FormBody error={reset.error} className="space-y-5">
          <input hidden type="email" autoComplete="username" value={account.email} readOnly />
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label="รหัสผ่านใหม่"
                type="password"
                autoComplete="new-password"
                hint="อย่างน้อย 10 ตัวอักษร เครื่องอื่นที่เข้าสู่ระบบไว้ต้องเข้าใหม่"
                autoFocus
              />
            )}
          </form.AppField>
          <form.SubmitButton>บันทึกและเข้าสู่ระบบ</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </div>
  )
}
