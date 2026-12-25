import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { Member, Organization, OrganizationRole } from '@vitthas/contracts'
import { KeyRound, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { PageHeader, Section } from '~/components/page'
import { OneTimeLink } from '~/components/share-link'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { api } from '~/lib/api'
import { day } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { useOrganization } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'
import { Invitations } from './invitations'
import { RoleSelect } from './role-select'

export function MembersPage() {
  const organization = useOrganization()
  return (
    // ลิงก์ที่เพิ่งสร้างเป็นขององค์กรเดิม
    <div key={organization.id}>
      <PageHeader
        title={`สมาชิกของ ${organization.name}`}
        note="ทุกคนในองค์กรเห็นทุกโปรเจกต์ขององค์กร เจ้าของเชิญและนำคนออกได้"
      />
      <div className="space-y-14">
        {organization.role === 'owner' && <Invitations organization={organization} />}
        <Members organization={organization} />
      </div>
    </div>
  )
}

function useMemberMutations(organization: string) {
  const queryClient = useQueryClient()
  const me = useCurrentUser()
  const onError = (error: Error) => toast.error(error.message)
  const refresh = (member: Member) =>
    Promise.all([
      queryClient.invalidateQueries(queries.members(organization)),
      // เปลี่ยนบทบาทของตัวเองแล้วเมนูที่เห็นต้องเปลี่ยนตาม
      member.id === me.id && queryClient.invalidateQueries(queries.organizations()),
    ])
  return {
    setRole: useMutation({
      mutationFn: ({ member, role }: { member: Member; role: OrganizationRole }) =>
        api.setMemberRole(organization, member.id, role),
      onSuccess: async (_, { member, role }) => {
        await refresh(member)
        toast.success(`${member.name} เป็น${ROLES[role].label}แล้ว`)
      },
      onError,
    }),
    remove: useMutation({
      mutationFn: (member: Member) => api.removeMember(organization, member.id),
      onSuccess: async (_, member) => {
        await refresh(member)
        toast.success(`นำ ${member.name} ออกแล้ว`)
      },
      onError,
    }),
    resetPassword: useMutation({
      mutationFn: (member: Member) => api.createPasswordReset(member.id),
      onError,
    }),
  }
}

function Members({ organization }: { organization: Organization }) {
  const { data: members } = useSuspenseQuery(queries.members(organization.id))
  const me = useCurrentUser()
  const { setRole, remove, resetPassword } = useMemberMutations(organization.id)
  const editable = organization.role === 'owner'
  return (
    <Section title={`อยู่ในองค์กร ${members.length} คน`}>
      {resetPassword.data && (
        <div className="mb-4">
          <OneTimeLink
            title={`ส่งลิงก์นี้ให้ ${resetPassword.variables.name} ตั้งรหัสผ่านใหม่ ใช้ได้ครั้งเดียวใน 24 ชั่วโมง`}
            path={`/reset-password/${resetPassword.data.token}`}
          />
        </div>
      )}
      <ul className="divide-y border-y">
        {members.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <div className="min-w-48 flex-1">
              <p className="flex items-center gap-2 font-medium">
                <span className="truncate">{member.name}</span>
                {member.id === me.id && <Badge variant="outline">คุณ</Badge>}
              </p>
              <p className="truncate text-[13px] text-muted-foreground">
                {member.email} เข้าร่วม {day(member.joinedAt)}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {editable ? (
                <RoleSelect
                  label={`บทบาทของ ${member.name}`}
                  value={member.role}
                  disabled={setRole.isPending}
                  onChange={(role) => setRole.mutate({ member, role })}
                />
              ) : (
                <span className="px-2 text-muted-foreground">{ROLES[member.role].label}</span>
              )}
              {/* รหัสผ่านเปิดได้ทุกองค์กรที่คนนั้นอยู่ จึงให้เฉพาะผู้ดูแลระบบ */}
              {me.isAdmin && member.id !== me.id && (
                <Button
                  variant="ghost"
                  size="icon-lg"
                  title="สร้างลิงก์ตั้งรหัสผ่านใหม่"
                  aria-label={`สร้างลิงก์ตั้งรหัสผ่านใหม่ให้ ${member.name}`}
                  disabled={resetPassword.isPending}
                  onClick={() => resetPassword.mutate(member)}
                >
                  <KeyRound aria-hidden />
                </Button>
              )}
              {editable && member.id !== me.id && (
                <ConfirmButton
                  variant="ghost"
                  size="icon-lg"
                  title={`นำ ${member.name} ออกหรือไม่`}
                  aria-label={`นำ ${member.name} ออก`}
                  description="คนนี้เห็นโปรเจกต์ในองค์กรนี้ไม่ได้ทันที ส่วนโปรเจกต์ กฎแจ้งเตือน และ API key ที่สร้างไว้ยังใช้ได้ต่อ"
                  action="นำออก"
                  onConfirm={() => remove.mutate(member)}
                >
                  <UserMinus aria-hidden />
                </ConfirmButton>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}
