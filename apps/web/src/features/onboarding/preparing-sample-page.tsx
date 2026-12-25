import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from '@tanstack/react-router'
import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '~/components/page'
import { queries } from '~/lib/queries'

const POLL_MS = 1_000
/** ปกติเสร็จในสิบกว่าวินาที */
const SLOW_MS = 60_000

/** ปัญหาที่ระบบจำลองใน `packages/simulator` ใส่ไว้ */
const PUZZLES = [
  'GET /orders ช้าลงมากตั้งแต่เมื่อไร และเสียเวลาไปกับอะไร',
  'POST /orders ล้มเหลวเพราะโค้ดบรรทัดไหน',
  'deploy ครั้งไหนควรย้อนกลับ',
]

/** รอจนข้อมูลตัวอย่างพร้อมแล้วพาไปดูเอง */
export function PreparingSamplePage() {
  const { project } = useParams({ from: '/_focus/projects/$project/preparing' })
  const navigate = useNavigate()
  const [slow, setSlow] = useState(false)
  const { data, isError } = useQuery({
    ...queries.projects(),
    refetchInterval: POLL_MS,
    throwOnError: false,
  })
  const waiting = data?.find(({ slug }) => slug === project)?.sample === 'preparing'

  useEffect(() => {
    if (!waiting) void navigate({ to: '/', search: { project }, replace: true })
  }, [waiting, project, navigate])

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="mx-auto w-full max-w-md">
      <PageHeader
        title="กำลังเตรียมร้านค้าจำลอง"
        note="ระบบกำลังส่ง trace ย้อนหลัง 24 ชั่วโมงเข้ามา ใช้เวลาราว 15 วินาที"
      />
      <p role="status" className="flex items-center gap-3 rounded-xl border bg-card p-5">
        <LoaderCircle className="size-5 shrink-0 animate-spin text-primary" aria-hidden />
        {isError ? 'ติดต่อเซิร์ฟเวอร์ไม่ได้ กำลังลองใหม่' : 'หน้านี้เปลี่ยนเองเมื่อข้อมูลพร้อม'}
      </p>
      {slow && (
        <p className="mt-3 text-[13px] text-muted-foreground">
          นานกว่าปกติ ดูสาเหตุได้ด้วยคำสั่ง <code className="font-mono">docker compose logs worker ingest</code>
        </p>
      )}
      <h2 className="mt-10 font-semibold">ลองหาคำตอบสามข้อนี้</h2>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground marker:text-foreground">
        {PUZZLES.map((puzzle) => (
          <li key={puzzle} className="pl-1">
            {puzzle}
          </li>
        ))}
      </ol>
    </div>
  )
}
