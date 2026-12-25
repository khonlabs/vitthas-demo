import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { type Invitation, type InviteInput, InviteInputSchema, type Organization } from '@vitthas/contracts'
import { cn } from 'cn'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { Section } from '~/components/page'
import { CopyLink, LocalLinkWarning } from '~/components/share-link'
import { Button } from '~/components/ui/button'
import { api } from '~/lib/api'
import { dateTime } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { RoleSelect } from './role-select'

const NEW_INVITE: InviteInput = { email: '', role: 'member' }

/** เพิ่มอีเมลก่อนแล้วจึงได้ลิงก์ไปส่งเอง ใช้ได้ทันทีโดยไม่ต้องตั้งค่า SMTP */
export function Invitations({ organization }: { organization: Organization }) {
  const queryClient = useQueryClient()
  const { data: pending } = useSuspenseQuery(queries.invitations(organization.id))
  const refresh = () => queryClient.invalidateQueries(queries.invitations(organization.id))
  const create = useMutation({
    mutationFn: (input: InviteInput) => api.invite(organization.id, input),
    onSuccess: async () => {
      await refresh()
      form.reset()
    },
  })
  const revoke = useMutation({
    mutationFn: (invitation: Invitation) => api.revokeInvitation(organization.id, invitation.id),
    onSuccess: async (_, { email }) => {
      await refresh()
      toast.success(`ยกเลิกคำเชิญของ ${email} แล้ว ลิงก์ที่ส่งไปใช้ไม่ได้อีก`)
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
    <Section
      title={`เชิญคนเข้า ${organization.name}`}
      note="เพิ่มอีเมลก่อน แล้วคัดลอกลิงก์ของคนนั้นไปส่งทางแชต เปิดลิงก์แล้วสร้างบัญชีได้เลย"
    >
      <form.AppForm>
        <form.FormBody error={create.error} className="flex flex-wrap items-start gap-3">
          <div className="min-w-56 flex-1">
            <form.AppField name="email">
              {(field) => (
                <field.TextField
                  label="อีเมลของคนที่จะเชิญ"
                  type="email"
                  placeholder="friend@example.com"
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
            <form.SubmitButton className="w-auto px-5">เพิ่มอีเมล</form.SubmitButton>
          </div>
        </form.FormBody>
      </form.AppForm>
      {pending.length > 0 && (
        <>
          <h3 className="mt-6 mb-1 text-[13px] text-muted-foreground">รอเข้าร่วม {pending.length} คน</h3>
          <ul className="divide-y border-y">
            {pending.map((invitation) => (
              <PendingInvitation
                key={invitation.id}
                invitation={invitation}
                isNew={invitation.id === create.data?.id}
                onRevoke={() => revoke.mutate(invitation)}
                revoking={revoke.isPending}
              />
            ))}
          </ul>
          <LocalLinkWarning />
        </>
      )}
    </Section>
  )
}

type PendingInvitationProps = {
  invitation: Invitation
  /** เพิ่งเพิ่ม ขั้นต่อไปคือคัดลอกลิงก์ของคนนี้ */
  isNew: boolean
  onRevoke: () => void
  revoking: boolean
}

function PendingInvitation({ invitation, isNew, onRevoke, revoking }: PendingInvitationProps) {
  const { email, role, token, expiresAt } = invitation
  return (
    <li className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 px-1 py-2.5', isNew && 'bg-accent/40')}>
      <div className="min-w-40 flex-1">
        <p className="truncate font-medium">{email}</p>
        <p className="text-[13px] text-muted-foreground">
          {ROLES[role].label} ลิงก์ใช้ได้ถึง {dateTime(expiresAt)} น.
        </p>
      </div>
      <div className="flex items-center gap-1">
        <CopyLink
          path={`/invite/${token}`}
          label="คัดลอกลิงก์เชิญ"
          aria-label={`คัดลอกลิงก์เชิญของ ${email}`}
          size="lg"
          variant={isNew ? 'default' : 'outline'}
        />
        <Button
          variant="ghost"
          size="icon-lg"
          title="ยกเลิกคำเชิญ"
          aria-label={`ยกเลิกคำเชิญของ ${email}`}
          disabled={revoking}
          onClick={onRevoke}
        >
          <X aria-hidden />
        </Button>
      </div>
    </li>
  )
}
