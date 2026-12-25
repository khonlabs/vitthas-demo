import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { Menu } from 'lucide-react'
import { useSidebar } from '~/components/ui/sidebar'
import { CountBadge } from './count-badge'
import { useNav } from './use-nav'

const ITEM =
  'relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&_svg]:size-6'

/** The most used pages within reach of a thumb. The rest is in the menu. */
export function BottomBar() {
  const nav = useNav()
  const { setOpenMobile } = useSidebar()
  return (
    <nav
      aria-label="Shortcuts"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-background/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      {nav
        .filter((item) => item.pinned)
        .map(({ to, label, Icon, active, count }) => (
          <Link
            key={to}
            to={to}
            aria-current={active ? 'page' : undefined}
            className={cn(ITEM, active ? 'font-bold' : 'text-muted-foreground')}
          >
            <Icon aria-hidden strokeWidth={active ? 2.5 : 1.9} />
            {label}
            {count > 0 && <CountBadge count={count} className="absolute top-1 left-1/2 h-4 min-w-4 px-1" />}
          </Link>
        ))}
      <button type="button" onClick={() => setOpenMobile(true)} className={cn(ITEM, 'text-muted-foreground')}>
        <Menu aria-hidden strokeWidth={1.9} />
        Menu
      </button>
    </nav>
  )
}
