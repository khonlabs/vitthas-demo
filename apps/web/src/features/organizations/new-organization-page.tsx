import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { BackLink, PageHeader } from '~/components/page'
import { Button } from '~/components/ui/button'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useCurrentUser } from '~/lib/session'
import { useSignOut } from '~/lib/use-sign-out'
import { OrganizationForm } from './organization-form'

export function NewOrganizationPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const hasOther = useSuspenseQuery(queries.organizations()).data.length > 0
  const create = useMutation({
    mutationFn: api.createOrganization,
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries(queries.organizations())
      await navigate({ to: '/projects', search: { organization: id } })
    },
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        back={hasOther && <BackLink to="/">กลับ</BackLink>}
        title="สร้างองค์กร"
        note="โปรเจกต์ในองค์กรเห็นได้เฉพาะคนที่คุณเชิญเข้ามา"
      />
      <OrganizationForm action="สร้างองค์กร" error={create.error} onSubmit={create.mutateAsync} wide />
      {!hasOther && <NoOrganization />}
    </div>
  )
}

/** คนที่ถูกนำออกจากองค์กรสุดท้าย หรือลบองค์กรของตัวเองไปแล้ว */
function NoOrganization() {
  const { email } = useCurrentUser()
  const signOut = useSignOut()
  return (
    <aside className="mt-10 space-y-3 border-t pt-6 text-[13px] text-muted-foreground">
      <p>ตอนนี้ {email} ไม่ได้อยู่ในองค์กรไหน ถ้าจะเข้าองค์กรของคนอื่น ให้ขอลิงก์เชิญสำหรับอีเมลนี้ แล้วเปิดลิงก์ได้เลย</p>
      <Button variant="outline" size="sm" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        ออกจากระบบ
      </Button>
    </aside>
  )
}
