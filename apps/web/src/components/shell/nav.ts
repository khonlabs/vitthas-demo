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
  | '/settings/organization'

type NavItem = {
  to: NavTarget
  label: string
  Icon: LucideIcon
  /** Also in the bar at the bottom of small screens, which has room for four. */
  pinned?: boolean
  /** Opened now and then, so it stays out of the way at the bottom of the menu. */
  setup?: boolean
}

const PROJECT_NAV: NavItem[] = [
  { to: '/', label: 'Overview', Icon: LayoutDashboard, pinned: true },
  { to: '/issues', label: 'Issues', Icon: CircleAlert, pinned: true },
  { to: '/requests', label: 'Requests', Icon: ListTree, pinned: true },
  { to: '/routes', label: 'Routes', Icon: RouteIcon },
  { to: '/errors', label: 'Errors', Icon: Bug },
  { to: '/deploys', label: 'Deploys', Icon: Rocket },
  { to: '/alerts', label: 'Alerts', Icon: BellRing, pinned: true },
  { to: '/connect', label: 'Connect', Icon: PlugZap, setup: true },
  { to: '/settings', label: 'Settings', Icon: Settings, setup: true },
]

/** For pages about the whole organization, and all there is while it has no projects. */
const ORGANIZATION_NAV: NavItem[] = [
  { to: '/projects', label: 'Projects', Icon: LayoutGrid, pinned: true },
  { to: '/settings/organization', label: 'Settings', Icon: Settings, pinned: true, setup: true },
]

export const navFor = (project: Project | undefined) => (project ? PROJECT_NAV : ORGANIZATION_NAV)
