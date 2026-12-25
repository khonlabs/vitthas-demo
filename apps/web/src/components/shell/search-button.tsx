import { Search } from 'lucide-react'
import { Kbd } from '~/components/ui/kbd'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '~/components/ui/sidebar'
import { useUi } from '~/stores/ui'

/** Opens the command palette. */
export function SearchButton() {
  const setCommandOpen = useUi((s) => s.setCommandOpen)
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          variant="outline"
          tooltip="Search or go to"
          aria-label="Search or go to"
          className="text-muted-foreground"
          onClick={() => {
            setOpenMobile(false)
            setCommandOpen(true)
          }}
        >
          <Search aria-hidden />
          <span className="flex-1 group-data-[collapsible=icon]:hidden">Search or go to…</span>
          <Kbd className="group-data-[collapsible=icon]:hidden max-lg:hidden">⌘K</Kbd>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
