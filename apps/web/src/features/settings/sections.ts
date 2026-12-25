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
  /**
   * `owner` for settings of this organization, `admin` for settings every organization shares.
   * The API must use the matching guard as well.
   */
  only?: 'owner' | 'admin'
}

/** เมนูของหน้าตั้งค่า เพิ่มส่วนใหม่ด้วยหนึ่งบรรทัดที่นี่กับไฟล์ `routes/_app/settings.<ชื่อ>.tsx` */
const SECTIONS: SettingsSection[] = [
  { to: '/settings/project', label: 'โปรเจกต์นี้', Icon: Boxes },
  { to: '/settings/organization', label: 'องค์กร', Icon: Building2 },
  { to: '/settings/members', label: 'สมาชิก', Icon: Users },
  { to: '/settings/ai', label: 'AI', Icon: Sparkles, only: 'owner' },
  { to: '/settings/account', label: 'บัญชีของฉัน', Icon: CircleUser },
  { to: '/settings/email', label: 'อีเมล', Icon: Mail, only: 'admin' },
]

type Viewer = { isAdmin: boolean; isOwner: boolean; hasProject: boolean }

export function sectionsFor({ isAdmin, isOwner, hasProject }: Viewer) {
  const allowed = { owner: isOwner, admin: isAdmin }
  return SECTIONS.filter(
    ({ to, only }) => (!only || allowed[only]) && (hasProject || to !== '/settings/project'),
  )
}
