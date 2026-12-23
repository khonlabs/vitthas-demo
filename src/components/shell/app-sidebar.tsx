import { useQuery } from '@tanstack/react-query'
import { Link, useMatchRoute } from '@tanstack/react-router'
import { m } from 'motion/react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '~/components/ui/sidebar'
import { NOW } from '~/lib/clock'
import { dateTime } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { NAV } from './nav'
import { ProjectMenu } from './project-menu'
import { ThemeMenu } from './theme-menu'

/** ช่วงเวลาซ้อนกันแบบ waterfall */
const Mark = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden className="shrink-0 text-sidebar-primary">
    <g fill="currentColor">
      <rect y={1} width={20} height={4} rx={1.5} />
      <rect x={3} y={8} width={9} height={4} rx={1.5} opacity={0.6} />
      <rect x={9} y={15} width={8} height={4} rx={1.5} />
    </g>
  </svg>
)

function useAttentionCounts() {
  const { project } = useScope()
  const errors = useQuery({ ...queries.errors(project), throwOnError: false })
  const alerts = useQuery({ ...queries.alerts(project), throwOnError: false })
  return {
    '/errors': errors.data?.filter((e) => e.status === 'open').length,
    '/alerts': alerts.data?.filter((a) => a.firing).length,
  } as Partial<Record<string, number>>
}

export function AppSidebar() {
  const counts = useAttentionCounts()
  const matchRoute = useMatchRoute()
  const { setOpenMobile } = useSidebar()
  return (
    <Sidebar collapsible="icon" className="border-none!">
      <SidebarHeader className="h-14 justify-center px-3.5">
        <Link
          to="/"
          onClick={() => setOpenMobile(false)}
          className="flex items-center gap-2.5 rounded-md text-lg font-semibold text-sidebar-accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <Mark />
          <span className="group-data-[collapsible=icon]:hidden">Vitthas</span>
        </Link>
      </SidebarHeader>
      <div className="px-2 pb-1">
        <ProjectMenu />
      </div>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="เมนูหลัก">
            <SidebarMenu className="gap-1">
              {NAV.map(({ to, label, Icon }) => {
                const active =
                  !!matchRoute({ to, fuzzy: to !== '/' }) ||
                  (to === '/requests' && !!matchRoute({ to: '/traces/$traceId' }))
                const count = counts[to]
                return (
                  <SidebarMenuItem key={to}>
                    {active && (
                      <m.span
                        layoutId="nav-active"
                        className="absolute inset-0 rounded-md bg-sidebar-accent"
                        transition={{ type: 'spring', bounce: 0.15, duration: 0.45 }}
                      />
                    )}
                    <SidebarMenuButton
                      isActive={active}
                      tooltip={label}
                      className="relative h-9 data-active:bg-transparent"
                      render={<Link to={to} onClick={() => setOpenMobile(false)} />}
                    >
                      <Icon aria-hidden />
                      <span className="flex-1">{label}</span>
                      {!!count && (
                        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-critical-strong px-1.5 text-xs font-medium text-white tabular-nums group-data-[collapsible=icon]:hidden">
                          {count}
                        </span>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-3 pb-4">
        <p className="px-2 text-[13px] text-sidebar-foreground/80 group-data-[collapsible=icon]:hidden">
          ข้อมูลจำลอง ณ {dateTime(NOW)} น.
        </p>
        <ThemeMenu />
      </SidebarFooter>
    </Sidebar>
  )
}
