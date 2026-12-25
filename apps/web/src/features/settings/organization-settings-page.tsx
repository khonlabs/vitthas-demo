import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { Organization, OrganizationInput } from '@vitthas/contracts'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { PageHeader, Section, TextLink } from '~/components/page'
import { OrganizationForm } from '~/features/organizations/organization-form'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useOrganization, useProjectsIn } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'

export function OrganizationSettingsPage() {
  const organization = useOrganization()
  const isOwner = organization.role === 'owner'
  return (
    // ชื่อที่พิมพ์ค้างไว้เป็นขององค์กรเดิม
    <div key={organization.id}>
      <PageHeader title={organization.name} note="คนในองค์กรนี้เท่านั้นที่เห็นโปรเจกต์และข้อมูลข้างใน" />
      <div className="space-y-14">
        {isOwner && <RenameOrganization organization={organization} />}
        <LeaveOrganization organization={organization} />
        {isOwner && <DeleteOrganization organization={organization} />}
      </div>
    </div>
  )
}

function RenameOrganization({ organization }: { organization: Organization }) {
  const queryClient = useQueryClient()
  const rename = useMutation({
    mutationFn: (input: OrganizationInput) => api.renameOrganization(organization.id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries(queries.organizations())
      toast.success('บันทึกชื่อแล้ว')
    },
  })
  return (
    <Section title="เปลี่ยนชื่อ">
      <OrganizationForm
        name={organization.name}
        action="บันทึก"
        error={rename.error}
        onSubmit={rename.mutateAsync}
      />
    </Section>
  )
}

/** โหลดใหม่ทั้งหน้า ข้อมูลขององค์กรที่ไม่มีสิทธิ์เห็นแล้วจะได้ไม่ค้างอยู่ในหน่วยความจำ */
const useExit = (exit: () => Promise<unknown>) =>
  useMutation({
    mutationFn: exit,
    onSuccess: () => window.location.assign('/'),
    onError: (error) => toast.error(error.message),
  })

function LeaveOrganization({ organization }: { organization: Organization }) {
  const me = useCurrentUser()
  const { data: members } = useSuspenseQuery(queries.members(organization.id))
  const leave = useExit(() => api.removeMember(organization.id, me.id))
  const hasOtherOwner = members.some((member) => member.role === 'owner' && member.id !== me.id)
  if (organization.role === 'owner' && !hasOtherOwner)
    return (
      <Section
        title="ออกจากองค์กร"
        note={
          <>
            คุณเป็นเจ้าของคนเดียว ให้คนอื่นเป็นเจ้าของใน<TextLink to="/settings/members">หน้าสมาชิก</TextLink>ก่อน
            แล้วจึงออกได้
          </>
        }
      />
    )
  return (
    <Section title="ออกจากองค์กร" note="คุณจะไม่เห็นโปรเจกต์ในองค์กรนี้อีก จนกว่าเจ้าของจะเชิญกลับเข้ามา">
      <ConfirmButton
        variant="outline"
        size="lg"
        disabled={leave.isPending}
        title={`ออกจาก ${organization.name} หรือไม่`}
        description="บัญชีและองค์กรอื่นของคุณยังอยู่เหมือนเดิม"
        action="ออกจากองค์กร"
        onConfirm={() => leave.mutate()}
      >
        ออกจากองค์กร
      </ConfirmButton>
    </Section>
  )
}

function DeleteOrganization({ organization }: { organization: Organization }) {
  const projects = useProjectsIn(organization.id).length
  const remove = useExit(() => api.deleteOrganization(organization.id))
  return (
    <Section
      title="ลบองค์กร"
      note={`${projects > 1 ? `ทั้ง ${projects} โปรเจกต์` : 'โปรเจกต์'}และข้อมูลข้างในหายไปถาวร ส่วนบัญชีของสมาชิกยังอยู่`}
    >
      <ConfirmButton
        variant="destructive"
        size="lg"
        disabled={remove.isPending}
        title={`ลบ ${organization.name} หรือไม่`}
        description="ทุกคนในองค์กรจะเข้าโปรเจกต์ไม่ได้ทันที และกู้คืนไม่ได้"
        action="ลบองค์กร"
        typeToConfirm={organization.name}
        onConfirm={() => remove.mutate()}
      >
        ลบองค์กร
      </ConfirmButton>
    </Section>
  )
}
