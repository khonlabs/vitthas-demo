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

/** Menu of the settings page. A new section is one line here plus a `routes/_app/settings.<name>.tsx` file. */
const SECTIONS: SettingsSection[] = [
  { to: '/settings/project', label: 'This project', Icon: Boxes },
  { to: '/settings/organization', label: 'Organization', Icon: Building2 },
  { to: '/settings/members', label: 'Members', Icon: Users },
  { to: '/settings/ai', label: 'AI', Icon: Sparkles, only: 'owner' },
  { to: '/settings/account', label: 'My account', Icon: CircleUser },
  { to: '/settings/email', label: 'Email', Icon: Mail, only: 'admin' },
]

type Viewer = { isAdmin: boolean; isOwner: boolean; hasProject: boolean }

export function sectionsFor({ isAdmin, isOwner, hasProject }: Viewer) {
  const allowed = { owner: isOwner, admin: isAdmin }
  return SECTIONS.filter(
    ({ to, only }) => (!only || allowed[only]) && (hasProject || to !== '/settings/project'),
  )
}
