import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Building2, ChevronsUpDown, LayoutGrid, Plus, UserPlus } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { ProjectMark } from '~/components/project-mark'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '~/components/ui/sidebar'
import { count } from '~/lib/format'
import { frameworksOf } from '~/lib/frameworks'
import { queries } from '~/lib/queries'
import { useOrganization, useOrganizations, useProjectsIn, useScope, useSwitchProject } from '~/lib/scope'
import { useShownProject } from './use-nav'

/** Switches project and organization. Open error counts show which project needs a look. */
export function ProjectMenu() {
  const project = useShownProject()
  const organization = useOrganization()
  const projects = useProjectsIn(organization.id)
  const others = useOrganizations().filter(({ id }) => id !== organization.id)
  const { range } = useScope()
  const [opened, setOpened] = useState(false)
  // This needs data from every project, so wait until the menu opens
  const summaries = useQuery({
    ...queries.projectSummaries(organization.id, range),
    enabled: opened,
    throwOnError: false,
  })
  const switchProject = useSwitchProject()
  const { setOpenMobile } = useSidebar()
  const close = () => setOpenMobile(false)
  const title = project?.name ?? organization.name
  return (
    <SidebarMenu className="min-w-0 flex-1">
      <SidebarMenuItem>
        <DropdownMenu onOpenChange={(open) => open && setOpened(true)}>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" tooltip={title} />}>
            <ProjectMark name={title} />
            <span className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate font-medium">{title}</span>
              <span className="truncate text-xs text-muted-foreground">
                {project ? organization.name : count(projects.length, 'project')}
              </span>
            </span>
            <ChevronsUpDown
              className="size-4 text-muted-foreground group-data-[collapsible=icon]:hidden"
              aria-hidden
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
            <Caption>{organization.name}</Caption>
            <DropdownMenuRadioGroup
              value={project?.slug ?? ''}
              onValueChange={(slug: string) => {
                close()
                void switchProject(slug)
              }}
            >
              {projects.map((p) => {
                const open = summaries.data?.find((s) => s.slug === p.slug)?.openErrors
                return (
                  <DropdownMenuRadioItem key={p.slug} value={p.slug} closeOnClick className="gap-3 py-2">
                    <ProjectMark name={p.name} className="bg-accent text-foreground" />
                    <span className="grid min-w-0 flex-1 leading-snug">
                      <span className="font-medium">{p.name}</span>
                      <span className="truncate text-[13px] text-muted-foreground">{frameworksOf(p)}</span>
                      {!!open && (
                        <span className="text-[13px] text-critical-ink">{count(open, 'open error')}</span>
                      )}
                    </span>
                  </DropdownMenuRadioItem>
                )
              })}
            </DropdownMenuRadioGroup>
            <DropdownMenuItem className="h-9" render={<Link to="/projects" onClick={close} />}>
              <LayoutGrid aria-hidden /> All projects
            </DropdownMenuItem>
            <DropdownMenuItem
              className="h-9"
              render={<Link to="/projects/new" search={{ organization: organization.id }} onClick={close} />}
            >
              <Plus aria-hidden /> Create project
            </DropdownMenuItem>
            {organization.role === 'owner' && (
              <DropdownMenuItem className="h-9" render={<Link to="/settings/members" onClick={close} />}>
                <UserPlus aria-hidden /> Invite people
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {others.length > 0 && <Caption>Switch organization</Caption>}
            {others.map(({ id, name }) => (
              <DropdownMenuItem
                key={id}
                className="h-9"
                render={
                  <Link
                    to="/"
                    search={{ organization: id, project: undefined, service: undefined }}
                    onClick={close}
                  />
                }
              >
                <Building2 aria-hidden /> <span className="truncate">{name}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem className="h-9" render={<Link to="/organizations/new" onClick={close} />}>
              <Plus aria-hidden /> Create organization
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

const Caption = ({ children }: { children: ReactNode }) => (
  <p className="truncate px-2 pt-1.5 pb-1 text-[13px] text-muted-foreground">{children}</p>
)
