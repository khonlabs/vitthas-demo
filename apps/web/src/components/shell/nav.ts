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

const SETTINGS: NavItem = { to: '/settings', label: 'ตั้งค่า', Icon: Settings }

const PROJECT_NAV: NavItem[] = [
  { to: '/', label: 'ภาพรวม', Icon: LayoutDashboard },
  { to: '/issues', label: 'ปัญหา', Icon: CircleAlert },
  { to: '/requests', label: 'คำขอ', Icon: ListTree },
  { to: '/routes', label: 'Routes', Icon: RouteIcon },
  { to: '/errors', label: 'ข้อผิดพลาด', Icon: Bug },
  { to: '/deploys', label: 'Deploy', Icon: Rocket },
  { to: '/alerts', label: 'การแจ้งเตือน', Icon: BellRing },
  { to: '/connect', label: 'การเชื่อมต่อ', Icon: PlugZap },
  SETTINGS,
]

/** องค์กรที่ยังไม่มีโปรเจกต์มีแค่หน้าสร้างโปรเจกต์กับหน้าตั้งค่า */
const EMPTY_NAV: NavItem[] = [{ to: '/projects', label: 'โปรเจกต์', Icon: LayoutGrid }, SETTINGS]

export const navFor = (project: Project | undefined) => (project ? PROJECT_NAV : EMPTY_NAV)
