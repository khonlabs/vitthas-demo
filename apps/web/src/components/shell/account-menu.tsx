import { Link } from '@tanstack/react-router'
import { Ellipsis, LogOut, UserCog } from 'lucide-react'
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
import { useSignOut } from '~/hooks/use-sign-out'
import { useCurrentUser } from '~/lib/session'
import { type Theme, useUi } from '~/stores/ui'
import { THEMES } from './themes'

export function AccountMenu() {
  const user = useCurrentUser()
  const { setOpenMobile } = useSidebar()
  const signOut = useSignOut()
  const theme = useUi((s) => s.theme)
  const setTheme = useUi((s) => s.setTheme)
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" aria-label={`Account and theme: ${user.name}`} />}
          >
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-full border bg-accent text-[13px] font-semibold"
            >
              {user.name[0]}
            </span>
            <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            </span>
            <Ellipsis
              className="size-4 text-muted-foreground group-data-[collapsible=icon]:hidden"
              aria-hidden
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-60">
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
              {THEMES.map(({ value, label, Icon }) => (
                <DropdownMenuRadioItem key={value} value={value} className="h-10 gap-3">
                  <Icon aria-hidden /> {label} theme
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="h-10 gap-3"
              render={<Link to="/settings/account" onClick={() => setOpenMobile(false)} />}
            >
              <UserCog aria-hidden /> My account
            </DropdownMenuItem>
            <DropdownMenuItem
              className="h-10 gap-3"
              disabled={signOut.isPending}
              onClick={() => signOut.mutate()}
            >
              <LogOut aria-hidden /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
