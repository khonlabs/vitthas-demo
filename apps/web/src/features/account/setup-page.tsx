import { useMutation } from '@tanstack/react-query'
import { NewAccountInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader } from '~/components/page'
import { api } from '~/lib/api'
import { useSignedIn } from './use-signed-in'

/** หน้าแรกที่เห็นหลังติดตั้ง มีฟอร์มเดียวแล้วไปต่อได้เลย */
export function SetupPage() {
  const onSignedIn = useSignedIn()
  const create = useMutation({
    mutationFn: api.createOwner,
    onSuccess: () => onSignedIn('/projects/new'),
  })
  const form = useAppForm({
    defaultValues: { name: '', email: '', password: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: NewAccountInputSchema },
    onSubmit: ({ value }) => create.mutateAsync(value).catch(() => {}),
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader title="สร้างบัญชีเจ้าของ" note="คุณเป็นคนแรกที่เปิดระบบนี้ บัญชีนี้จะจัดการโปรเจกต์และเชิญทีมได้" />
      <form.AppForm>
        <form.FormBody error={create.error} className="space-y-5">
          <form.AppField name="name">
            {(field) => <field.TextField label="ชื่อ" autoComplete="name" autoFocus />}
          </form.AppField>
          <form.AppField name="email">
            {(field) => <field.TextField label="อีเมล" type="email" autoComplete="email" />}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label="รหัสผ่าน"
                type="password"
                autoComplete="new-password"
                hint="อย่างน้อย 10 ตัวอักษร"
              />
            )}
          </form.AppField>
          <form.SubmitButton>สร้างบัญชี</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </div>
  )
}
