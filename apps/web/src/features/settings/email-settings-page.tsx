import { useStore } from '@tanstack/react-form'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { type EmailSettings, type SmtpSettings, SmtpSettingsSchema } from '@vitthas/contracts'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, Section } from '~/components/page'
import { SendTest } from '~/components/send-test'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useCurrentUser } from '~/lib/session'

const EMPTY: SmtpSettings = { host: '', port: 587, username: '', password: '', from: '' }

export function EmailSettingsPage() {
  const { saved } = useSuspenseQuery(queries.emailSettings()).data
  return (
    <>
      <PageHeader title="อีเมล" note="เซิร์ฟเวอร์ที่ใช้ส่งการแจ้งเตือนทางอีเมล ใช้ร่วมกันทุกองค์กรในระบบนี้" />
      <div className="space-y-14">
        <SmtpForm saved={saved} />
        {saved && <TurnOffEmail />}
      </div>
    </>
  )
}

/** ฟอร์มเลือกกฎแจ้งเตือนต้องรู้ด้วยว่าใช้อีเมลได้หรือยัง */
function useRefreshEmail() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries(queries.emailSettings()),
      queryClient.invalidateQueries({ queryKey: ['alerts'] }),
    ])
}

function SmtpForm({ saved }: { saved: EmailSettings | null }) {
  const { email } = useCurrentUser()
  const refresh = useRefreshEmail()
  const save = useMutation({
    mutationFn: api.saveEmailSettings,
    onSuccess: async () => {
      await refresh()
      toast.success('บันทึกค่าอีเมลแล้ว')
    },
  })
  const { hasPassword = false, ...visible } = saved ?? {}
  const form = useAppForm({
    defaultValues: { ...EMPTY, ...visible },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: SmtpSettingsSchema },
    onSubmit: ({ value, formApi }) =>
      save.mutateAsync(value).then(
        () => formApi.reset({ ...value, password: '' }),
        () => {},
      ),
  })
  const values = useStore(form.store, (state) => state.values)
  const smtp = SmtpSettingsSchema.safeParse(values).data
  return (
    <form.AppForm>
      <form.FormBody error={save.error} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <form.AppField name="host">
            {(field) => (
              <field.TextField
                label="เซิร์ฟเวอร์ SMTP"
                placeholder="smtp.example.com"
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </form.AppField>
          <form.AppField name="port">
            {(field) => <field.NumberField label="Port" inputMode="numeric" min={1} max={65535} />}
          </form.AppField>
        </div>
        <form.AppField name="username">
          {(field) => (
            <field.TextField
              label="ชื่อผู้ใช้"
              autoComplete="off"
              spellCheck={false}
              hint="เว้นว่างถ้าเซิร์ฟเวอร์ไม่ต้องเข้าสู่ระบบ"
            />
          )}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label="รหัสผ่าน"
              type="password"
              autoComplete="new-password"
              hint={hasPassword ? 'เว้นว่างเพื่อใช้รหัสผ่านที่บันทึกไว้' : 'Gmail ต้องใช้รหัสผ่านสำหรับแอป ไม่ใช่รหัสผ่านของบัญชี'}
            />
          )}
        </form.AppField>
        <form.AppField name="from">
          {(field) => (
            <field.TextField
              label="อีเมลผู้ส่ง"
              type="email"
              autoComplete="off"
              placeholder="alerts@example.com"
              hint="ผู้ให้บริการส่วนใหญ่ให้ใช้เฉพาะอีเมลที่ยืนยันแล้ว"
            />
          )}
        </form.AppField>
        <div className="flex flex-wrap items-center gap-3">
          <form.SubmitButton className="w-auto px-5">บันทึก</form.SubmitButton>
          <SendTest
            key={JSON.stringify(values)}
            send={smtp && (() => api.testEmailSettings(smtp))}
            sent={`ส่งไปที่ ${email} แล้ว ถ้าไม่เห็นให้ดูในอีเมลขยะ`}
          />
        </div>
      </form.FormBody>
    </form.AppForm>
  )
}

function TurnOffEmail() {
  const refresh = useRefreshEmail()
  const remove = useMutation({
    mutationFn: api.removeEmailSettings,
    onSuccess: async () => {
      await refresh()
      toast.success('เลิกใช้อีเมลแล้ว')
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <Section title="เลิกใช้อีเมล" note="ลบค่าและรหัสผ่านที่บันทึกไว้ กฎที่ส่งทางอีเมลจะส่งไม่ถึงจนกว่าจะตั้งค่าใหม่">
      <ConfirmButton
        variant="destructive"
        size="lg"
        disabled={remove.isPending}
        title="เลิกใช้อีเมลหรือไม่"
        description="กฎที่ส่งทางอีเมลของทุกองค์กรจะส่งไม่ถึงจนกว่าจะตั้งค่าใหม่"
        action="เลิกใช้อีเมล"
        onConfirm={() => remove.mutate()}
      >
        เลิกใช้อีเมล
      </ConfirmButton>
    </Section>
  )
}
