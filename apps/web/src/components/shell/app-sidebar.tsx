import { Link } from '@tanstack/react-router'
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
import { AccountMenu } from './account-menu'
import { BrandMark } from './brand-mark'
import { CountBadge } from './count-badge'
import { ProjectMenu } from './project-menu'
import { useNav } from './use-nav'

export function AppSidebar() {
  const nav = useNav()
  const { setOpenMobile } = useSidebar()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center px-6">
        <Link
          to="/"
          onClick={() => setOpenMobile(false)}
          className="flex w-fit items-center gap-3 rounded-md text-xl font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          <BrandMark />
          <span className="group-data-[collapsible=icon]:hidden">Vitthas</span>
        </Link>
      </SidebarHeader>
      <div className="px-3 pb-1">
        <ProjectMenu />
      </div>
      <SidebarContent>
        <SidebarGroup className="px-3">
          <nav aria-label="Main">
            <SidebarMenu className="gap-1">
              {nav.map(({ to, label, Icon, active, count }) => (
                <SidebarMenuItem key={to}>
                  {active && (
                    <m.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-full bg-sidebar-accent"
                      transition={{ type: 'spring', bounce: 0.15, duration: 0.45 }}
                    />
                  )}
                  <SidebarMenuButton
                    isActive={active}
                    tooltip={label}
                    className="relative data-active:bg-transparent"
                    render={<Link to={to} onClick={() => setOpenMobile(false)} />}
                  >
                    <Icon aria-hidden strokeWidth={active ? 2.5 : 1.9} />
                    <span className="flex-1 group-data-[collapsible=icon]:hidden">{label}</span>
                    {count > 0 && (
                      <CountBadge
                        count={count}
                        className="group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:right-0"
                      />
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="px-3 pb-3">
        <AccountMenu />
      </SidebarFooter>
    </Sidebar>
  )
}
