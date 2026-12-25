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
  /** Settings shared by every organization. The API needs the `admin` guard as well. */
  adminOnly?: true
}

/** Menu of the settings page. A new section is one line here plus a `routes/_app/settings.<name>.tsx` file. */
const SECTIONS: SettingsSection[] = [
  { to: '/settings/project', label: 'This project', Icon: Boxes },
  { to: '/settings/organization', label: 'Organization', Icon: Building2 },
  { to: '/settings/members', label: 'Members', Icon: Users },
  { to: '/settings/account', label: 'My account', Icon: CircleUser },
  { to: '/settings/email', label: 'Email', Icon: Mail, adminOnly: true },
  { to: '/settings/ai', label: 'AI', Icon: Sparkles, adminOnly: true },
]

type Viewer = { isAdmin: boolean; hasProject: boolean }

export const sectionsFor = ({ isAdmin, hasProject }: Viewer) =>
  SECTIONS.filter(
    ({ to, adminOnly }) => (!adminOnly || isAdmin) && (hasProject || to !== '/settings/project'),
  )
