import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRight, CircleCheck, LoaderCircle } from 'lucide-react'
import { useEffect } from 'react'
import { RouteName } from '~/components/badges'
import { buttonVariants } from '~/components/ui/button'
import { queries } from '~/lib/queries'

const POLL_MS = 2_000

/** รอ trace แรกแล้วพาไปดูทันที ผู้ใช้ไม่ต้องกดตรวจหรือโหลดหน้าใหม่เอง */
export function FirstTrace({ project }: { project: string }) {
  const queryClient = useQueryClient()
  const { data, isError } = useQuery({
    ...queries.activity(project),
    refetchInterval: (query) => (query.state.data?.firstTrace ? false : POLL_MS),
    throwOnError: false,
  })
  const trace = data?.firstTrace
  // บริการแรกของโปรเจกต์มาพร้อม trace แรก หน้าอื่นจึงต้องโหลดรายชื่อใหม่ก่อนเปิดได้
  useEffect(() => {
    if (trace) void queryClient.invalidateQueries(queries.projects())
  }, [trace, queryClient])

  return (
    <div role="status" className="rounded-xl border bg-card p-5">
      {trace ? (
        <div className="flex animate-in flex-wrap items-center justify-between gap-4 fade-in slide-in-from-bottom-1">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-semibold">
              <CircleCheck className="size-5 text-good-ink" aria-hidden /> ได้รับ trace แรกแล้ว
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground">
              <RouteName method={trace.method} path={trace.path} /> จาก {trace.service}
            </p>
          </div>
          <Link
            to="/traces/$traceId"
            params={{ traceId: trace.id }}
            search={{ project }}
            className={buttonVariants({ size: 'lg', className: 'px-4' })}
          >
            เปิดดู trace นี้ <ArrowRight aria-hidden />
          </Link>
        </div>
      ) : (
        <p className="flex items-center gap-3">
          <LoaderCircle className="size-5 shrink-0 animate-spin text-primary" aria-hidden />
          {isError ? 'ติดต่อเซิร์ฟเวอร์ไม่ได้ กำลังลองใหม่' : 'กำลังรอ trace แรก หน้านี้เปลี่ยนเองเมื่อข้อมูลมาถึง'}
        </p>
      )}
    </div>
  )
}
