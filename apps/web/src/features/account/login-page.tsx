import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { SignInInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader } from '~/components/page'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'

export function LoginPage() {
  const { next = '/' } = useSearch({ from: '/_focus/login' })
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const signIn = useMutation({
    mutationFn: api.signIn,
    onSuccess: async () => {
      queryClient.removeQueries(queries.session())
      await navigate({ href: next })
    },
  })
  const form = useAppForm({
    defaultValues: { email: '', password: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: SignInInputSchema },
    onSubmit: ({ value }) => signIn.mutateAsync(value).catch(() => {}),
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader title="เข้าสู่ระบบ" />
      <form.AppForm>
        <form.FormBody error={signIn.error} className="space-y-5">
          <form.AppField name="email">
            {(field) => <field.TextField label="อีเมล" type="email" autoComplete="email" autoFocus />}
          </form.AppField>
          <form.AppField name="password">
            {(field) => <field.TextField label="รหัสผ่าน" type="password" autoComplete="current-password" />}
          </form.AppField>
          <form.SubmitButton>เข้าสู่ระบบ</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </div>
  )
}
