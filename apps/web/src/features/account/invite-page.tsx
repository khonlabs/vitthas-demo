import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { AcceptInvitationInputSchema, type InvitationPreview } from '@vitthas/contracts'
import type { ReactNode } from 'react'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, TextLink } from '~/components/page'
import { Button, buttonVariants } from '~/components/ui/button'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { useSignOut } from '~/lib/use-sign-out'
import { useSignedIn } from './use-signed-in'

/** คนที่ได้รับเชิญตั้งแค่ชื่อกับรหัสผ่าน หรือกดเข้าร่วมเมื่อมีบัญชีอยู่แล้ว */
export function InvitePage() {
  const { token } = useParams({ from: '/_focus/invite/$token' })
  const { user } = useSuspenseQuery(queries.session()).data
  const { data: invitation } = useSuspenseQuery(queries.invitation(token))
  const props = { token, invitation }
  if (user) return user.email === invitation.email ? <Join {...props} /> : <OtherAccount {...props} />
  return invitation.hasAccount ? <SignInFirst {...props} /> : <NewAccount {...props} />
}

type InviteProps = { token: string; invitation: InvitationPreview }

function Frame({ invitation, children }: { invitation: InvitationPreview; children: ReactNode }) {
  const { organization, invitedBy, role } = invitation
  const { label, can } = ROLES[role]
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        title={`${invitedBy ? `${invitedBy} ชวนคุณ` : 'คุณได้รับเชิญ'}เข้า ${organization.name}`}
        note={`Vitthas บอกว่า backend พังเพราะอะไร คุณเข้าร่วมในฐานะ${label} ${can}`}
      />
      {children}
    </div>
  )
}

const homeOf = ({ organization }: InvitationPreview) => `/?organization=${organization.id}`

function NewAccount({ token, invitation }: InviteProps) {
  const onSignedIn = useSignedIn()
  const accept = useMutation({
    mutationFn: (input: { name: string; password: string }) => api.acceptInvitation(token, input),
    onSuccess: () => onSignedIn(homeOf(invitation)),
  })
  const form = useAppForm({
    defaultValues: { name: '', password: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: AcceptInvitationInputSchema },
    onSubmit: ({ value }) => accept.mutateAsync(value).catch(() => {}),
  })
  return (
    <Frame invitation={invitation}>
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
          <form.SubmitButton>สร้างบัญชีและเข้าร่วม</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Frame>
  )
}

const SignInFirst = ({ token, invitation }: InviteProps) => (
  <Frame invitation={invitation}>
    <p className="mb-5">{invitation.email} มีบัญชีอยู่แล้ว เข้าสู่ระบบก่อน แล้วจะกลับมาหน้านี้เพื่อเข้าร่วม</p>
    <Link
      to="/login"
      search={{ next: `/invite/${token}` }}
      className={buttonVariants({ size: 'lg', className: 'w-full' })}
    >
      เข้าสู่ระบบ
    </Link>
  </Frame>
)

function Join({ token, invitation }: InviteProps) {
  const onJoined = useSignedIn()
  const join = useMutation({
    mutationFn: () => api.joinOrganization(token),
    // มองเห็นโปรเจกต์เพิ่มขึ้น จึงเริ่มใหม่เหมือนเพิ่งเข้าสู่ระบบ
    onSuccess: () => onJoined(homeOf(invitation)),
  })
  return (
    <Frame invitation={invitation}>
      {join.error && (
        <p role="alert" className="mb-4 text-critical-ink">
          {join.error.message}
        </p>
      )}
      <Button size="lg" className="w-full" disabled={join.isPending} onClick={() => join.mutate()}>
        เข้าร่วม {invitation.organization.name}
      </Button>
    </Frame>
  )
}

/** เจ้าขององค์กรที่เปิดลองลิงก์ของคนอื่นจะเห็นหน้านี้ ลิงก์ยังไม่ถูกใช้ */
function OtherAccount({ token, invitation }: InviteProps) {
  const { user } = useSuspenseQuery(queries.session()).data
  const signOut = useSignOut(`/invite/${token}`)
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        title={`ลิงก์นี้สำหรับ ${invitation.email}`}
        note={`ตอนนี้คุณเข้าสู่ระบบด้วย ${user?.email} ลิงก์ยังไม่ถูกใช้ ถ้าคุณเป็นคนเชิญ ส่งลิงก์ให้คนนั้นได้เลย`}
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button
          variant="outline"
          size="lg"
          className="px-4"
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
        >
          ออกจากระบบเพื่อใช้ลิงก์นี้
        </Button>
        <TextLink to="/">กลับไปหน้าภาพรวม</TextLink>
      </div>
    </div>
  )
}
