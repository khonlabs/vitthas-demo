import {
  BellRing,
  Bug,
  CircleAlert,
  LayoutDashboard,
  ListTree,
  type LucideIcon,
  PlugZap,
  Rocket,
  Route as RouteIcon,
  Settings,
} from 'lucide-react'

type NavTarget =
  '/' | '/issues' | '/requests' | '/routes' | '/errors' | '/deploys' | '/alerts' | '/connect' | '/settings'

export const NAV: { to: NavTarget; label: string; Icon: LucideIcon }[] = [
  { to: '/', label: 'ภาพรวม', Icon: LayoutDashboard },
  { to: '/issues', label: 'ปัญหา', Icon: CircleAlert },
  { to: '/requests', label: 'คำขอ', Icon: ListTree },
  { to: '/routes', label: 'Routes', Icon: RouteIcon },
  { to: '/errors', label: 'ข้อผิดพลาด', Icon: Bug },
  { to: '/deploys', label: 'Deploy', Icon: Rocket },
  { to: '/alerts', label: 'การแจ้งเตือน', Icon: BellRing },
  { to: '/connect', label: 'การเชื่อมต่อ', Icon: PlugZap },
  { to: '/settings', label: 'ตั้งค่า', Icon: Settings },
]
