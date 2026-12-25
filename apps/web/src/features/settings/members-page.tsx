import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { Member, UserRole } from '@vitthas/contracts'
import { KeyRound, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { OneTimeLink } from '~/components/one-time-link'
import { PageHeader, Section } from '~/components/page'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { api } from '~/lib/api'
import { day } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { useCurrentUser } from '~/lib/session'
import { Invitations } from './invitations'
import { RoleSelect } from './role-select'

export function MembersPage() {
  const { role } = useCurrentUser()
  const isOwner = role === 'owner'
  return (
    <>
      <PageHeader title="สมาชิก" note="ทุกคนเห็นทุกโปรเจกต์ เจ้าของจัดการสมาชิกและตั้งค่าระบบได้ด้วย" />
      <div className="space-y-14">
        {isOwner && <Invitations />}
        <Members editable={isOwner} />
      </div>
    </>
  )
}

function useMemberMutations() {
  const queryClient = useQueryClient()
  const me = useCurrentUser()
  const onError = (error: Error) => toast.error(error.message)
  const refresh = (member: Member) =>
    Promise.all([
      queryClient.invalidateQueries(queries.members()),
      // เปลี่ยนบทบาทของตัวเองแล้วเมนูที่เห็นต้องเปลี่ยนตาม
      member.id === me.id && queryClient.invalidateQueries(queries.session()),
    ])
  return {
    setRole: useMutation({
      mutationFn: ({ member, role }: { member: Member; role: UserRole }) =>
        api.setMemberRole(member.id, role),
      onSuccess: async (_, { member, role }) => {
        await refresh(member)
        toast.success(`${member.name} เป็น${ROLES[role].label}แล้ว`)
      },
      onError,
    }),
    remove: useMutation({
      mutationFn: (member: Member) => api.removeMember(member.id),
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

function Members({ editable }: { editable: boolean }) {
  const { data: members } = useSuspenseQuery(queries.members())
  const me = useCurrentUser()
  const { setRole, remove, resetPassword } = useMemberMutations()
  return (
    <Section title={`ใช้งานอยู่ ${members.length} คน`}>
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
            {editable ? (
              <div className="flex items-center gap-1">
                <RoleSelect
                  label={`บทบาทของ ${member.name}`}
                  value={member.role}
                  disabled={setRole.isPending}
                  onChange={(role) => setRole.mutate({ member, role })}
                />
                {member.id !== me.id && (
                  <>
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
                    <ConfirmButton
                      variant="ghost"
                      size="icon-lg"
                      title={`นำ ${member.name} ออกหรือไม่`}
                      aria-label={`นำ ${member.name} ออก`}
                      description="คนนี้ออกจากระบบทันทีและเข้าใหม่ไม่ได้ ส่วนโปรเจกต์ กฎแจ้งเตือน และ API key ที่สร้างไว้ยังใช้ได้ต่อ"
                      action="นำออก"
                      onConfirm={() => remove.mutate(member)}
                    >
                      <UserMinus aria-hidden />
                    </ConfirmButton>
                  </>
                )}
              </div>
            ) : (
              <span className="text-muted-foreground">{ROLES[member.role].label}</span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  )
}
