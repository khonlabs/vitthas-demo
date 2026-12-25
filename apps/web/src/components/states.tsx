import { type UseQueryResult, useQueryErrorResetBoundary } from '@tanstack/react-query'
import { type ErrorComponentProps, useRouter } from '@tanstack/react-router'
import { cn } from 'cn'
import { Compass, Hammer, Lock, type LucideIcon, Unplug } from 'lucide-react'
import { type ReactNode, useEffect } from 'react'
import { TextLink } from '~/components/page'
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
import { ApiError, isForbidden, isNotBuilt } from '~/lib/api-error'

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

/** หน้าที่อยู่ในเมนูแสดงแทนเฉพาะส่วนเนื้อหา ผู้ใช้จึงไปที่อื่นต่อได้ */
export function NotFound() {
  useEffect(() => {
    document.title = 'ไม่พบหน้า | Vitthas'
  }, [])
  return (
    <EmptyState
      icon={Compass}
      title={<h1>ไม่พบสิ่งที่คุณเปิด</h1>}
      action={<TextLink to="/">กลับไปหน้าภาพรวม</TextLink>}
    >
      ลิงก์อาจพิมพ์ผิดหรือข้อมูลถูกลบไปแล้ว
    </EmptyState>
  )
}

/** โหลดหน้าไม่สำเร็จ เมนูยังอยู่ จึงลองใหม่หรือไปหน้าอื่นได้ */
export function PageError({ error }: ErrorComponentProps) {
  const router = useRouter()
  const { reset } = useQueryErrorResetBoundary()
  if (isNotBuilt(error))
    return (
      <EmptyState icon={Hammer} title={<h1>{error.message}</h1>}>
        หน้าจอพร้อมแล้ว รอการคำนวณข้อมูลฝั่งเซิร์ฟเวอร์
      </EmptyState>
    )
  if (isForbidden(error))
    return (
      <EmptyState icon={Lock} title={<h1>ส่วนนี้สำหรับเจ้าของระบบ</h1>}>
        {error.message}
      </EmptyState>
    )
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
      {error instanceof ApiError ? error.message : 'หน้าจอทำงานผิดพลาด'}
    </EmptyState>
  )
}

/** โหลดบางส่วนของหน้าไม่สำเร็จ ส่วนอื่นยังใช้งานได้ตามปกติ */
export function SectionError({ query }: { query: Pick<UseQueryResult, 'error' | 'refetch' | 'isFetching'> }) {
  if (isNotBuilt(query.error))
    return <p className="rounded-xl border border-dashed p-5 text-muted-foreground">{query.error?.message}</p>
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-5">
      <p>{query.error?.message}</p>
      <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
        ลองอีกครั้ง
      </Button>
    </div>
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
