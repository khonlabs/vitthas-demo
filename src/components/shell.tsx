import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BellRing, Bug, LayoutDashboard, ListTree, Moon, PlugZap, Rocket, Route as RouteIcon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { dateTime } from '~/lib/format'
import { queries } from '~/lib/queries'
import { NOW } from '~/mocks/fixtures'
import { useUi } from '~/stores/ui'

const NAV = [
  { to: '/', label: 'ภาพรวม', Icon: LayoutDashboard },
  { to: '/routes', label: 'Routes', Icon: RouteIcon },
  { to: '/requests', label: 'คำขอ', Icon: ListTree },
  { to: '/errors', label: 'ข้อผิดพลาด', Icon: Bug },
  { to: '/deploys', label: 'Deploy', Icon: Rocket },
  { to: '/alerts', label: 'การแจ้งเตือน', Icon: BellRing },
  { to: '/setup', label: 'การเชื่อมต่อ', Icon: PlugZap },
] as const

/** ช่วงเวลาสี่แถบซ้อนกันแบบ waterfall */
const Mark = () => (
  <svg width={22} height={22} viewBox="0 0 22 22" aria-hidden className="text-primary">
    <g fill="currentColor">
      <rect x={1} y={2} width={20} height={4} rx={1.5} />
      <rect x={4} y={9} width={9} height={4} rx={1.5} opacity={0.65} />
      <rect x={10} y={16} width={8} height={4} rx={1.5} />
    </g>
  </svg>
)

export function Shell({ children }: { children: ReactNode }) {
  const { theme, setTheme } = useUi()
  const errors = useQuery(queries.errors('all'))
  const alerts = useQuery(queries.alerts())
  const counts: Record<string, number | undefined> = {
    '/errors': errors.data?.filter((e) => e.status === 'open').length,
    '/alerts': alerts.data?.filter((a) => a.firing).length,
  }
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[212px_minmax(0,1fr)]">
      <a href="#main" className="bg-primary text-primary-foreground sr-only z-50 rounded px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">ข้ามไปเนื้อหา</a>
      <aside className="border-border bg-card border-b lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-4 pt-3 lg:pt-5 lg:pb-4">
          <Link to="/" className="flex items-center gap-2 text-[17px] font-semibold"><Mark />Vitthas</Link>
          <button
            type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'ใช้ธีมสว่าง' : 'ใช้ธีมมืด'}
            className="text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 place-items-center rounded-md"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
        <nav aria-label="เมนูหลัก" className="flex gap-0.5 overflow-x-auto px-2 py-2 lg:flex-col lg:py-0">
          {NAV.map(({ to, label, Icon }) => (
            <Link
              key={to} to={to} activeOptions={{ exact: to === '/', includeSearch: false }}
              className="text-muted-foreground hover:text-foreground data-[status=active]:bg-accent data-[status=active]:text-foreground flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 whitespace-nowrap data-[status=active]:font-medium"
            >
              <Icon size={16} aria-hidden />
              {label}
              {!!counts[to] && <span className="bg-critical-soft text-critical-ink ml-auto rounded px-1.5 text-xs font-medium tabular-nums">{counts[to]}</span>}
            </Link>
          ))}
        </nav>
        <p className="text-muted-foreground mt-auto hidden px-4 py-4 text-xs lg:block">
          ข้อมูลจำลอง ณ {dateTime(NOW)} น.<br />ยังไม่ได้ต่อ backend
        </p>
      </aside>
      <main id="main" className="mx-auto w-full max-w-[1320px] min-w-0 px-4 py-5 sm:px-7 lg:py-7">{children}</main>
    </div>
  )
}
