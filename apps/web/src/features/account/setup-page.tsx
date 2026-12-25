import { useMutation } from '@tanstack/react-query'
import { SetupInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader } from '~/components/page'
import { api } from '~/lib/api'
import { useSignedIn } from './use-signed-in'

/** หน้าแรกที่เห็นหลังติดตั้ง มีฟอร์มเดียวแล้วไปต่อได้เลย */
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
      <PageHeader title="เริ่มใช้งาน Vitthas" note="คุณเป็นคนแรกที่เปิดระบบนี้ บัญชีนี้จึงเป็นผู้ดูแลระบบ" />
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
          <form.AppField name="organization">
            {(field) => (
              <field.TextField
                label="ชื่อองค์กร"
                placeholder="เช่น ชื่อทีมหรือบริษัท"
                autoComplete="organization"
                hint="รวมโปรเจกต์และคนที่ดูด้วยกัน เปลี่ยนชื่อภายหลังได้"
              />
            )}
          </form.AppField>
          <form.SubmitButton>เริ่มใช้งาน</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </div>
  )
}
