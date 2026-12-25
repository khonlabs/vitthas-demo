import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import { AcceptInvitationInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, TextLink } from '~/components/page'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { useSignedIn } from './use-signed-in'

/** คนที่ได้รับเชิญตั้งแค่ชื่อกับรหัสผ่าน แล้วเข้าใช้งานได้เลย */
export function InvitePage() {
  const { user } = useSuspenseQuery(queries.session()).data
  return user ? <AlreadySignedIn name={user.name} /> : <AcceptForm />
}

function AcceptForm() {
  const { token } = useParams({ from: '/_focus/invite/$token' })
  const { data: invitation } = useSuspenseQuery(queries.invitation(token))
  const onSignedIn = useSignedIn()
  const accept = useMutation({
    mutationFn: (input: { name: string; password: string }) => api.acceptInvitation(token, input),
    onSuccess: () => onSignedIn('/'),
  })
  const form = useAppForm({
    defaultValues: { name: '', password: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: AcceptInvitationInputSchema },
    onSubmit: ({ value }) => accept.mutateAsync(value).catch(() => {}),
  })
  const { label, can } = ROLES[invitation.role]
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        title={invitation.invitedBy ? `${invitation.invitedBy} ชวนคุณเข้าทีม` : 'คุณได้รับเชิญเข้าทีม'}
        note={`ดูได้ว่า backend พังเพราะอะไร คุณเข้าร่วมในฐานะ${label} ${can}`}
      />
      <form.AppForm>
        <form.FormBody error={accept.error} className="space-y-5">
          <p>
            <span className="block text-sm font-medium">อีเมลสำหรับเข้าสู่ระบบ</span>
            <span className="text-muted-foreground">{invitation.email}</span>
          </p>
          <input hidden type="email" autoComplete="username" value={invitation.email} readOnly />
          <form.AppField name="name">
            {(field) => <field.TextField label="ชื่อ" autoComplete="name" autoFocus />}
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
          <form.SubmitButton>เข้าร่วมทีม</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </div>
  )
}

/** เจ้าของที่เปิดลองลิงก์ของตัวเองจะเห็นหน้านี้ ลิงก์ยังไม่ถูกใช้ */
const AlreadySignedIn = ({ name }: { name: string }) => (
  <div className="mx-auto w-full max-w-sm">
    <PageHeader
      title="คุณมีบัญชีอยู่แล้ว"
      note={`คุณเข้าสู่ระบบในชื่อ ${name} ลิงก์นี้สำหรับคนที่ยังไม่มีบัญชี และยังใช้ได้อยู่ ส่งต่อให้คนที่คุณเชิญได้เลย`}
    />
    <TextLink to="/">ไปหน้าภาพรวม</TextLink>
  </div>
)
