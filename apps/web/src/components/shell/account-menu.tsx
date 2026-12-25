import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { CircleUser, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '~/components/ui/sidebar'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'

export function AccountMenu() {
  const { user } = useSuspenseQuery(queries.session()).data
  const signOut = useMutation({
    mutationFn: api.signOut,
    // โหลดใหม่ทั้งหน้า ข้อมูลของบัญชีเดิมจะได้ไม่ค้างอยู่ในหน่วยความจำ
    onSuccess: () => window.location.assign('/login'),
    onError: (error) => toast.error(error.message),
  })
  if (!user) return null
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton className="h-9" aria-label={`บัญชี ${user.name}`} />}>
            <CircleUser aria-hidden />
            <span className="truncate">{user.name}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-56">
            <p className="truncate px-2 py-1.5 text-[13px] text-muted-foreground">{user.email}</p>
            <DropdownMenuItem className="h-9" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              <LogOut aria-hidden /> ออกจากระบบ
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
