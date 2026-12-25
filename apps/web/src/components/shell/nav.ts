import type { Project } from '@vitthas/contracts'
import {
  BellRing,
  Bug,
  CircleAlert,
  LayoutDashboard,
  LayoutGrid,
  ListTree,
  type LucideIcon,
  PlugZap,
  Rocket,
  Route as RouteIcon,
  Settings,
} from 'lucide-react'

type NavTarget =
  | '/'
  | '/projects'
  | '/issues'
  | '/requests'
  | '/routes'
  | '/errors'
  | '/deploys'
  | '/alerts'
  | '/connect'
  | '/settings'

type NavItem = { to: NavTarget; label: string; Icon: LucideIcon }

const SETTINGS: NavItem = { to: '/settings', label: 'Settings', Icon: Settings }

const PROJECT_NAV: NavItem[] = [
  { to: '/', label: 'Overview', Icon: LayoutDashboard },
  { to: '/issues', label: 'Issues', Icon: CircleAlert },
  { to: '/requests', label: 'Requests', Icon: ListTree },
  { to: '/routes', label: 'Routes', Icon: RouteIcon },
  { to: '/errors', label: 'Errors', Icon: Bug },
  { to: '/deploys', label: 'Deploys', Icon: Rocket },
  { to: '/alerts', label: 'Alerts', Icon: BellRing },
  { to: '/connect', label: 'Connect', Icon: PlugZap },
  SETTINGS,
]

/** An organization without projects only has the project and settings pages. */
const EMPTY_NAV: NavItem[] = [{ to: '/projects', label: 'Projects', Icon: LayoutGrid }, SETTINGS]

export const navFor = (project: Project | undefined) => (project ? PROJECT_NAV : EMPTY_NAV)
