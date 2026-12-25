import { Boxes, Building2, CircleUser, type LucideIcon, Mail, Sparkles, Users } from 'lucide-react'

type SettingsTarget =
  | '/settings/project'
  | '/settings/organization'
  | '/settings/members'
  | '/settings/account'
  | '/settings/email'
  | '/settings/ai'

type SettingsSection = {
  to: SettingsTarget
  label: string
  Icon: LucideIcon
  /** การตั้งค่าที่ทุกองค์กรใช้ร่วมกัน API ต้องใช้ guard `admin` ด้วย */
  adminOnly?: true
}

/** เมนูของหน้าตั้งค่า เพิ่มส่วนใหม่ด้วยหนึ่งบรรทัดที่นี่กับไฟล์ `routes/_app/settings.<ชื่อ>.tsx` */
const SECTIONS: SettingsSection[] = [
  { to: '/settings/project', label: 'โปรเจกต์นี้', Icon: Boxes },
  { to: '/settings/organization', label: 'องค์กร', Icon: Building2 },
  { to: '/settings/members', label: 'สมาชิก', Icon: Users },
  { to: '/settings/account', label: 'บัญชีของฉัน', Icon: CircleUser },
  { to: '/settings/email', label: 'อีเมล', Icon: Mail, adminOnly: true },
  { to: '/settings/ai', label: 'AI', Icon: Sparkles, adminOnly: true },
]

type Viewer = { isAdmin: boolean; hasProject: boolean }

export const sectionsFor = ({ isAdmin, hasProject }: Viewer) =>
  SECTIONS.filter(
    ({ to, adminOnly }) => (!adminOnly || isAdmin) && (hasProject || to !== '/settings/project'),
  )
