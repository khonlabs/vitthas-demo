import { useQuery } from '@tanstack/react-query'
import { createLink } from '@tanstack/react-router'
import { BellRing, type LucideIcon, Rocket, UserPlus, X } from 'lucide-react'
import type { ComponentProps } from 'react'
import { Section } from '~/components/page'
import { Button } from '~/components/ui/button'
import { queries } from '~/lib/queries'
import { useOrganization, useProject } from '~/lib/scope'
import { useUi } from '~/stores/ui'

/** สิ่งที่ทำให้ใช้งานได้เต็มที่หลังต่อแอปได้แล้ว แต่ละข้อหายไปเองเมื่อทำแล้ว */
export function NextSteps() {
  const project = useProject()
  const organization = useOrganization()
  const hidden = useUi((s) => s.nextStepsHidden)
  const hide = useUi((s) => s.hideNextSteps)
  const options = { enabled: !hidden && !project.sample, throwOnError: false }
  const members = useQuery({ ...queries.members(organization.id), ...options })
  const alerts = useQuery({ ...queries.alerts(project.slug), ...options })
  const deploys = useQuery({ ...queries.deploys(project.slug), ...options })

  const alone = organization.role === 'owner' && members.data?.length === 1
  const unwatched = alerts.data?.length === 0
  // เวอร์ชันแรกที่เห็นนับเป็นหนึ่ง deploy แต่ยังไม่มีอะไรให้เทียบ
  const oneVersion = deploys.data && deploys.data.length < 2
  if (!options.enabled || !(alone || unwatched || oneVersion)) return null
  return (
    <Section
      title="ขั้นต่อไป"
      className="mt-12"
      actions={
        <Button variant="ghost" size="sm" onClick={hide}>
          <X aria-hidden /> ซ่อน
        </Button>
      }
    >
      <ul className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
        {oneVersion && (
          <StepLink
            to="/connect"
            icon={Rocket}
            title="บอกเวอร์ชันทุกครั้งที่ deploy"
            note="เปลี่ยน service.version ใน .env แล้วระบบบอกได้ว่าอะไรแย่ลงหลัง deploy ไหน"
          />
        )}
        {unwatched && (
          <StepLink to="/alerts" icon={BellRing} title="ตั้งการแจ้งเตือน" note="รู้ก่อนผู้ใช้เมื่อ API ช้าหรือล้มเหลว" />
        )}
        {alone && (
          <StepLink
            to="/settings/members"
            icon={UserPlus}
            title="เชิญคนเข้าองค์กร"
            note="เพิ่มอีเมลแล้วคัดลอกลิงก์ไปส่งในแชตได้เลย"
          />
        )}
      </ul>
    </Section>
  )
}

type StepProps = Omit<ComponentProps<'a'>, 'title'> & { icon: LucideIcon; title: string; note: string }

const StepLink = createLink(({ icon: Icon, title, note, ...props }: StepProps) => (
  <li className="relative flex gap-3 rounded-xl border p-4 transition-[border-color,box-shadow] duration-200 hover:border-primary/60 hover:shadow-md">
    <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
    <div className="min-w-0">
      <a {...props} className="row-link font-medium">
        {title}
      </a>
      <p className="text-[13px] text-pretty text-muted-foreground">{note}</p>
    </div>
  </li>
))
