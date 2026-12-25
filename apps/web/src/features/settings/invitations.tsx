import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { type Invitation, type InviteInput, InviteInputSchema } from '@vitthas/contracts'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { OneTimeLink } from '~/components/one-time-link'
import { Section } from '~/components/page'
import { Button } from '~/components/ui/button'
import { api } from '~/lib/api'
import { dateTime } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { RoleSelect } from './role-select'

const NEW_INVITE: InviteInput = { email: '', role: 'member' }

/** เชิญด้วยลิงก์ที่คัดลอกไปส่งเอง จึงใช้ได้ทันทีโดยไม่ต้องตั้งค่า SMTP */
export function Invitations() {
  const queryClient = useQueryClient()
  const { data: pending } = useSuspenseQuery(queries.invitations())
  const refresh = () => queryClient.invalidateQueries(queries.invitations())
  const create = useMutation({
    mutationFn: api.invite,
    onSuccess: async () => {
      form.reset()
      await refresh()
    },
  })
  const revoke = useMutation({
    mutationFn: (invitation: Invitation) => api.revokeInvitation(invitation.id),
    onSuccess: async (_, { email }) => {
      if (create.variables?.email.toLowerCase() === email) create.reset()
      await refresh()
      toast.success(`ยกเลิกคำเชิญของ ${email} แล้ว`)
    },
    onError: (error) => toast.error(error.message),
  })
  const form = useAppForm({
    defaultValues: NEW_INVITE,
    validationLogic: validateOnSubmit,
    validators: { onDynamic: InviteInputSchema },
    onSubmit: ({ value }) => create.mutateAsync(value).catch(() => {}),
  })
  return (
    <Section title="เชิญคนเข้าทีม" note="ได้ลิงก์ไปส่งทางแชตหรืออีเมลเอง ลิงก์ใช้ได้ครั้งเดียวภายใน 7 วัน">
      <form.AppForm>
        <form.FormBody error={create.error} className="flex flex-wrap items-start gap-3">
          <div className="min-w-56 flex-1">
            <form.AppField name="email">
              {(field) => (
                <field.TextField
                  label="อีเมล"
                  type="email"
                  placeholder="teammate@example.com"
                  autoComplete="off"
                />
              )}
            </form.AppField>
          </div>
          {/* ช่องอีเมลมีป้ายอยู่ข้างบน ส่วนที่เหลือเลื่อนลงมาให้อยู่แนวเดียวกับช่องกรอก */}
          <div className="flex items-center gap-3 sm:mt-[1.625rem]">
            <form.Field name="role">
              {(field) => (
                <RoleSelect
                  label="บทบาท"
                  value={field.state.value}
                  onChange={field.handleChange}
                  className="h-10!"
                />
              )}
            </form.Field>
            <form.SubmitButton className="w-auto px-5">สร้างลิงก์เชิญ</form.SubmitButton>
          </div>
        </form.FormBody>
      </form.AppForm>
      {create.data && (
        <div className="mt-4">
          <OneTimeLink
            title={`ส่งลิงก์นี้ให้ ${create.variables.email} ระบบแสดงให้เห็นครั้งเดียว`}
            path={`/invite/${create.data.token}`}
          />
        </div>
      )}
      {pending.length > 0 && (
        <>
          <h3 className="mt-6 mb-1 text-[13px] text-muted-foreground">รอตอบรับ</h3>
          <ul className="divide-y border-y">
            {pending.map((invitation) => (
              <li key={invitation.id} className="flex items-center gap-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{invitation.email}</p>
                  <p className="text-[13px] text-muted-foreground">
                    {ROLES[invitation.role].label} ใช้ได้ถึง {dateTime(invitation.expiresAt)} น.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  aria-label={`สร้างลิงก์ใหม่ให้ ${invitation.email}`}
                  disabled={create.isPending}
                  onClick={() => create.mutate({ email: invitation.email, role: invitation.role })}
                >
                  สร้างลิงก์ใหม่
                </Button>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  title="ยกเลิกคำเชิญ"
                  aria-label={`ยกเลิกคำเชิญของ ${invitation.email}`}
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(invitation)}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  )
}
