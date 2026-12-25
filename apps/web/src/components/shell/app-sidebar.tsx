import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { m } from 'motion/react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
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
import { SearchButton } from './search-button'
import { useNav, useServiceNav } from './use-nav'

export function AppSidebar() {
  const nav = useNav()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 flex-row items-center gap-1 px-3">
        <HomeLink />
        <ProjectMenu />
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <SidebarGroup className="px-3">
          <SearchButton />
        </SidebarGroup>
        <SidebarGroup className="px-3 pt-0">
          <nav aria-label="Main">
            <NavList items={nav.filter((item) => !item.setup)} />
          </nav>
        </SidebarGroup>
        <Services />
      </SidebarContent>
      <SidebarFooter className="px-3 pb-3">
        <nav aria-label="Setup">
          <NavList items={nav.filter((item) => item.setup)} />
        </nav>
        <AccountMenu />
      </SidebarFooter>
    </Sidebar>
  )
}

function HomeLink() {
  const { setOpenMobile } = useSidebar()
  return (
    <>
      <Link
        to="/projects"
        aria-label="All projects"
        title="All projects"
        onClick={() => setOpenMobile(false)}
        className="grid size-8 shrink-0 place-items-center rounded-md outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:hidden"
      >
        <BrandMark />
      </Link>
      <span aria-hidden className="text-lg text-axis group-data-[collapsible=icon]:hidden">
        /
      </span>
    </>
  )
}

function NavList({ items }: { items: ReturnType<typeof useNav> }) {
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarMenu className="gap-0.5">
      {items.map(({ to, label, Icon, active, count }) => (
        <SidebarMenuItem key={to}>
          {active && (
            <m.span
              layoutId="nav-active"
              className="absolute inset-0 rounded-md bg-sidebar-accent"
              transition={{ type: 'spring', bounce: 0.15, duration: 0.35 }}
            />
          )}
          <SidebarMenuButton
            isActive={active}
            tooltip={label}
            className="relative data-active:bg-transparent"
            render={<Link to={to} onClick={() => setOpenMobile(false)} />}
          >
            <Icon aria-hidden />
            <span className="flex-1 group-data-[collapsible=icon]:hidden">{label}</span>
            {count > 0 && (
              <CountBadge
                count={count}
                className="group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-top-0.5 group-data-[collapsible=icon]:-right-0.5 group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:px-1 group-data-[collapsible=icon]:text-[10px]"
              />
            )}
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  )
}

/** Opens a service on the map from any page. */
function Services() {
  const services = useServiceNav()
  const { setOpenMobile } = useSidebar()
  if (services.length === 0) return null
  return (
    <SidebarGroup className="px-3 group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel id="services-label">Services</SidebarGroupLabel>
      <nav aria-labelledby="services-label">
        <SidebarMenu className="gap-0.5">
          {services.map(({ id, hasIssues }) => (
            <SidebarMenuItem key={id}>
              <SidebarMenuButton
                render={
                  <Link
                    to="/"
                    search={{ open: id }}
                    onClick={() => setOpenMobile(false)}
                    activeProps={{ 'data-active': true }}
                    activeOptions={{ includeSearch: true }}
                  />
                }
              >
                <span className="grid size-4 place-items-center" aria-hidden>
                  <span
                    className={cn(
                      'size-2 rounded-full',
                      hasIssues ? 'bg-critical' : 'border border-muted-foreground',
                    )}
                  />
                </span>
                <span className="truncate">{id}</span>
                {hasIssues && <span className="sr-only">has open issues</span>}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </nav>
    </SidebarGroup>
  )
}
