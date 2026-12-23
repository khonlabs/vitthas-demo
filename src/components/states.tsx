import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { cn } from 'cn'
import { type LucideIcon, Unplug } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '~/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '~/components/ui/empty'
import { Skeleton } from '~/components/ui/skeleton'

type EmptyStateProps = { icon: LucideIcon; title: ReactNode; children?: ReactNode; action?: ReactNode }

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

/** โหลดหน้าไม่สำเร็จ เมนูยังอยู่ จึงลองใหม่หรือไปหน้าอื่นได้ */
export function PageError() {
  const router = useRouter()
  const { reset } = useQueryErrorResetBoundary()
  const retry = () => {
    reset()
    void router.invalidate()
  }
  return (
    <EmptyState
      icon={Unplug}
      title={<h1>แสดงหน้านี้ไม่ได้</h1>}
      action={
        <Button size="lg" onClick={retry}>
          ลองอีกครั้ง
        </Button>
      }
    >
      โหลดข้อมูลไม่สำเร็จ
    </EmptyState>
  )
}

/** โครงหน้าระหว่างรอข้อมูล ปรากฏช้าเล็กน้อย ข้อมูลที่มาเร็วจะได้ไม่กระพริบ */
export function PageSkeleton() {
  return (
    <div
      role="status"
      aria-label="กำลังโหลด"
      className="animate-in space-y-6 fade-in delay-150 fill-mode-both"
    >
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
