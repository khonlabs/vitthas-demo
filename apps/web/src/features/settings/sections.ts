import type { UserRole } from '@vitthas/contracts'
import { Boxes, type LucideIcon, Mail } from 'lucide-react'

type SettingsTarget = '/settings/project' | '/settings/email'

type SettingsSection = {
  to: SettingsTarget
  label: string
  Icon: LucideIcon
  /** การตั้งค่าของทั้งระบบ API ต้องใช้ guard `owner` ด้วย */
  ownerOnly?: true
}

/** เมนูของหน้าตั้งค่า เพิ่มส่วนใหม่ด้วยหนึ่งบรรทัดที่นี่กับไฟล์ `routes/_app/settings.<ชื่อ>.tsx` */
const SECTIONS: SettingsSection[] = [
  { to: '/settings/project', label: 'โปรเจกต์นี้', Icon: Boxes },
  { to: '/settings/email', label: 'อีเมล', Icon: Mail, ownerOnly: true },
]

export const sectionsFor = (role: UserRole) =>
  SECTIONS.filter(({ ownerOnly }) => !ownerOnly || role === 'owner')
