import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronsUpDown, LayoutGrid } from 'lucide-react'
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
import { frameworksOf } from '~/lib/frameworks'
import { queries } from '~/lib/queries'
import { useProject, useProjects, useScope, useSwitchProject } from '~/lib/scope'

/** สลับโปรเจค บอกจำนวนข้อผิดพลาดที่ค้างไว้ให้รู้ว่าโปรเจคไหนต้องดู */
export function ProjectMenu() {
  const project = useProject()
  const projects = useProjects()
  const { range } = useScope()
  const summaries = useQuery(queries.projectSummaries(range))
  const switchProject = useSwitchProject()
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                tooltip={project.name}
                className="ring-1 ring-sidebar-border ring-inset group-data-[collapsible=icon]:ring-0"
              />
            }
          >
            <ProjectMark name={project.name} className="bg-sidebar-primary text-sidebar" />
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              <span className="truncate font-medium text-sidebar-accent-foreground">{project.name}</span>
              <span className="truncate text-xs">{frameworksOf(project)}</span>
            </span>
            <ChevronsUpDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
            <DropdownMenuRadioGroup
              value={project.id}
              onValueChange={(id: string) => {
                setOpenMobile(false)
                switchProject(id)
              }}
            >
              {projects.map((p) => {
                const open = summaries.data?.find((s) => s.id === p.id)?.openErrors
                return (
                  <DropdownMenuRadioItem key={p.id} value={p.id} closeOnClick className="gap-3 py-2">
                    <ProjectMark name={p.name} className="bg-accent text-primary" />
                    <span className="grid min-w-0 flex-1 leading-snug">
                      <span className="font-medium">{p.name}</span>
                      <span className="truncate text-[13px] text-muted-foreground">{frameworksOf(p)}</span>
                      {!!open && <span className="text-[13px] text-critical-ink">ค้างแก้ {open} ข้อผิดพลาด</span>}
                    </span>
                  </DropdownMenuRadioItem>
                )
              })}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="h-9"
              render={<Link to="/projects" onClick={() => setOpenMobile(false)} />}
            >
              <LayoutGrid aria-hidden /> ดูทุกโปรเจค
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

export const ProjectMark = ({ name, className }: { name: string; className: string }) => (
  <span
    aria-hidden
    className={`grid size-8 shrink-0 place-items-center rounded-md text-[15px] font-semibold ${className}`}
  >
    {name[0]}
  </span>
)
