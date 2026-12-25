import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { type ErrorGroup, type IssueStatus, IssueStatusSchema } from '@vitthas/contracts'
import { Check, CircleCheck, RotateCcw } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import type { MouseEvent } from 'react'
import { ServiceTag, ToneBadge } from '~/components/badges'
import { SparkBars } from '~/components/charts/spark'
import { PageHeader } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { Button } from '~/components/ui/button'
import { focusHeading } from '~/lib/focus'
import { ago, int } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { STATUS_LABEL, useErrorStatus } from './use-error-status'

const pageRoute = getRouteApi('/_app/errors/')

const EMPTY: Record<IssueStatus, string> = {
  open: 'ไม่มีข้อผิดพลาดค้างอยู่',
  resolved: 'ยังไม่มีข้อผิดพลาดที่แก้แล้ว',
  ignored: 'ไม่มีข้อผิดพลาดที่เลิกติดตาม',
}

export function ErrorsPage() {
  const { project, service } = useScope()
  const { status = 'open' } = pageRoute.useSearch()
  const navigate = pageRoute.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.errors(project, service))
  if (!data) return <PageSkeleton />

  const byStatus = Object.groupBy(data, (g) => g.status)
  const shown = byStatus[status] ?? []
  const fresh = byStatus.open?.filter((g) => g.suspectDeploy).length ?? 0
  return (
    <>
      <PageHeader
        title={
          byStatus.open
            ? `ยังไม่แก้ ${byStatus.open.length} ข้อผิดพลาด${fresh ? ` เป็นของใหม่หลัง deploy ${fresh}` : ''}`
            : 'ไม่มีข้อผิดพลาดค้างอยู่'
        }
        note="ข้อผิดพลาดจากสาเหตุเดียวกันถูกรวมเป็นกลุ่มเดียว นับย้อนหลัง 24 ชั่วโมง"
      />
      <Segmented
        label="สถานะ"
        className="mb-4 w-full max-w-md"
        value={status}
        onChange={(next) =>
          navigate({
            search: (prev) => ({ ...prev, status: next === 'open' ? undefined : next }),
            replace: true,
            resetScroll: false,
          })
        }
        options={IssueStatusSchema.options.map((value) => ({
          value,
          label: `${STATUS_LABEL[value]} ${byStatus[value]?.length ?? 0}`,
        }))}
      />
      <Stale active={isPlaceholderData}>
        {shown.length === 0 ? (
          <EmptyState icon={CircleCheck} title={EMPTY[status]} />
        ) : (
          <ul className="border-t">
            <AnimatePresence initial={false} mode="popLayout">
              {shown.map((g) => (
                <m.li
                  key={g.fingerprint}
                  layout="position"
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
                  className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 border-b bg-background px-2 py-3.5 transition-colors hover:bg-muted/60 lg:grid-cols-[minmax(0,1fr)_8rem_7rem_auto]"
                >
                  <GroupRow group={g} />
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Stale>
    </>
  )
}

/** แถวที่เพิ่งเปลี่ยนสถานะจะหายไปจากรายการ จึงย้ายโฟกัสไปแถวข้างเคียง */
function focusNeighbour(button: HTMLElement) {
  const row = button.closest('li')
  const next = row?.nextElementSibling ?? row?.previousElementSibling
  const link = next?.querySelector('a')
  if (link) link.focus()
  else focusHeading()
}

function GroupRow({ group: g }: { group: ErrorGroup }) {
  const setStatus = useErrorStatus()
  const isOpen = g.status === 'open'
  const change = (e: MouseEvent<HTMLElement>) => {
    focusNeighbour(e.currentTarget)
    setStatus(g, isOpen ? 'resolved' : 'open')
  }
  return (
    <>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            to="/errors/$fingerprint"
            params={{ fingerprint: g.fingerprint }}
            className="row-link min-w-0 truncate text-[15px] font-semibold"
          >
            {g.type}
          </Link>
          {g.suspectDeploy && (
            <ToneBadge tone="critical">
              ใหม่หลัง {g.suspectDeploy.service} {g.suspectDeploy.version}
            </ToneBadge>
          )}
        </div>
        <p className="truncate font-mono text-[13px]">{g.message}</p>
        <p className="truncate text-[13px] text-muted-foreground">
          <ServiceTag service={g.service} /> ที่ {g.thrownIn}
        </p>
      </div>
      <div className="max-lg:hidden">
        <SparkBars values={g.trend} label="จำนวนครั้งรายชั่วโมงใน 24 ชั่วโมง" />
      </div>
      <div className="text-right tabular-nums max-lg:row-start-1 max-lg:col-start-2">
        <p className="font-semibold">{int(g.count)} ครั้ง</p>
        <p className="text-[13px] text-muted-foreground">{ago(g.lastSeen)}</p>
      </div>
      <div className="relative w-24 text-right max-lg:hidden">
        <Button
          variant="outline"
          aria-label={isOpen ? `ปิดเรื่อง ${g.type} ทำเครื่องหมายว่าแก้แล้ว` : `เปิดใหม่ ${g.type}`}
          onClick={change}
        >
          {isOpen ? <Check aria-hidden /> : <RotateCcw aria-hidden />}
          {isOpen ? 'ปิดเรื่อง' : 'เปิดใหม่'}
        </Button>
      </div>
    </>
  )
}
