import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { Menu } from 'lucide-react'
import { useSidebar } from '~/components/ui/sidebar'
import { CountBadge } from './count-badge'
import { useNav } from './use-nav'

const ITEM =
  'relative flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&_svg]:size-5'

/** The most used pages within reach of a thumb, floating above the page. The rest is in the menu. */
export function BottomBar() {
  const nav = useNav()
  const { setOpenMobile } = useSidebar()
  return (
    <nav
      aria-label="Shortcuts"
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md rounded-xl border bg-popover/90 p-1 shadow-lg backdrop-blur-md lg:hidden"
    >
      {nav
        .filter((item) => item.pinned)
        .map(({ to, label, Icon, active, count }) => (
          <Link
            key={to}
            to={to}
            aria-current={active ? 'page' : undefined}
            className={cn(ITEM, active ? 'bg-accent font-medium' : 'text-muted-foreground')}
          >
            <Icon aria-hidden />
            {label}
            {count > 0 && <CountBadge count={count} className="absolute top-1 left-1/2 h-4 min-w-4 px-1" />}
          </Link>
        ))}
      <button type="button" onClick={() => setOpenMobile(true)} className={cn(ITEM, 'text-muted-foreground')}>
        <Menu aria-hidden />
        Menu
      </button>
    </nav>
  )
}
