import { Link } from '@tanstack/react-router'
import { CircleUser, LogOut, UserCog } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '~/components/ui/sidebar'
import { useCurrentUser } from '~/lib/session'
import { useSignOut } from '~/lib/use-sign-out'

export function AccountMenu() {
  const user = useCurrentUser()
  const { setOpenMobile } = useSidebar()
  const signOut = useSignOut()
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton className="h-9" aria-label={`Account: ${user.name}`} />}
          >
            <CircleUser aria-hidden />
            <span className="truncate">{user.name}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-56">
            <p className="truncate px-2 py-1.5 text-[13px] text-muted-foreground">{user.email}</p>
            <DropdownMenuItem
              className="h-9"
              render={<Link to="/settings/account" onClick={() => setOpenMobile(false)} />}
            >
              <UserCog aria-hidden /> My account
            </DropdownMenuItem>
            <DropdownMenuItem className="h-9" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              <LogOut aria-hidden /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
