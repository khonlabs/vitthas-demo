import { cn } from 'cn'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '~/components/ui/empty'
import { Skeleton } from '~/components/ui/skeleton'

type EmptyStateProps = { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <Empty className="py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  )
}

/** โครงหน้าระหว่างรอข้อมูล ใช้เป็น pendingComponent ของทุก route */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="กำลังโหลด" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-5 w-120 max-w-full" />
      </div>
      <Skeleton className="h-72 w-full rounded-xl" />
      <div className="space-y-3">
        {[92, 78, 85, 64, 73].map((w) => (
          <Skeleton key={w} className="h-5" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  )
}

/** จางลงระหว่างรอข้อมูลชุดใหม่ แต่ยังอ่านชุดเดิมได้ */
export function Stale({
  active,
  className,
  children,
}: {
  active: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      aria-busy={active}
      className={cn('transition-opacity duration-200', active && 'opacity-60', className)}
    >
      {children}
    </div>
  )
}
