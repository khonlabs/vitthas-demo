import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChangePasswordInputSchema, ProfileInputSchema } from '@vitthas/contracts'
import { toast } from 'sonner'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, Section } from '~/components/page'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useCurrentUser } from '~/lib/session'

export function AccountPage() {
  return (
    <>
      <PageHeader title="บัญชีของฉัน" note="ชื่อที่ทีมเห็น อีเมลที่ใช้เข้าสู่ระบบ และรหัสผ่าน" />
      <div className="space-y-14">
        <Profile />
        <ChangePassword />
      </div>
    </>
  )
}

function Profile() {
  const { name, email } = useCurrentUser()
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries(queries.session()),
        // ชื่ออยู่ในรายชื่อสมาชิกของทุกองค์กรที่อยู่
        queryClient.invalidateQueries({ queryKey: ['members'] }),
      ])
      toast.success('บันทึกแล้ว')
    },
  })
  const form = useAppForm({
    defaultValues: { name, email },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: ProfileInputSchema },
    onSubmit: ({ value }) => save.mutateAsync(value).catch(() => {}),
  })
  return (
    <Section title="ข้อมูลบัญชี">
      <form.AppForm>
        <form.FormBody error={save.error} className="space-y-5">
          <form.AppField name="name">
            {(field) => <field.TextField label="ชื่อ" autoComplete="name" />}
          </form.AppField>
          <form.AppField name="email">
            {(field) => <field.TextField label="อีเมล" type="email" autoComplete="email" />}
          </form.AppField>
          <form.SubmitButton className="w-auto px-5">บันทึก</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}

function ChangePassword() {
  const { email } = useCurrentUser()
  const change = useMutation({
    mutationFn: api.changePassword,
    onSuccess: () => {
      form.reset()
      toast.success('เปลี่ยนรหัสผ่านแล้ว เครื่องอื่นต้องเข้าสู่ระบบใหม่')
    },
  })
  const form = useAppForm({
    defaultValues: { currentPassword: '', newPassword: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: ChangePasswordInputSchema },
    onSubmit: ({ value }) => change.mutateAsync(value).catch(() => {}),
  })
  return (
    <Section title="เปลี่ยนรหัสผ่าน">
      <form.AppForm>
        <form.FormBody error={change.error} className="space-y-5">
          {/* โปรแกรมจัดการรหัสผ่านต้องรู้ว่ารหัสใหม่เป็นของบัญชีไหน */}
          <input hidden type="email" autoComplete="username" value={email} readOnly />
          <form.AppField name="currentPassword">
            {(field) => (
              <field.TextField label="รหัสผ่านปัจจุบัน" type="password" autoComplete="current-password" />
            )}
          </form.AppField>
          <form.AppField name="newPassword">
            {(field) => (
              <field.TextField
                label="รหัสผ่านใหม่"
                type="password"
                autoComplete="new-password"
                hint="อย่างน้อย 10 ตัวอักษร"
              />
            )}
          </form.AppField>
          <form.SubmitButton className="w-auto px-5">เปลี่ยนรหัสผ่าน</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}
