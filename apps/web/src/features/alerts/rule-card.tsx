import type { AlertDelivery, AlertRule } from '@vitthas/contracts'
import { describeCondition, formatAlertValue } from '@vitthas/core/alert'
import { cn } from 'cn'
import { Mail, Pencil, Trash2, Webhook } from 'lucide-react'
import { useRef, useState } from 'react'
import { RouteName, ToneBadge } from '~/components/badges'
import { Button } from '~/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog'
import { Switch } from '~/components/ui/switch'
import { pageHeading } from '~/lib/focus'
import { dateTime, time } from '~/lib/format'
import { useProject } from '~/lib/scope'
import { RuleChart } from './rule-chart'
import { RuleSheet } from './rule-sheet'
import { useDeleteAlert, useToggleAlert } from './use-alert-mutations'

const INCIDENTS_SHOWN = 3

export function RuleCard({ rule }: { rule: AlertRule }) {
  const toggle = useToggleAlert()
  const route = useProject().routes.find((r) => r.id === rule.routeId)
  const Channel = rule.channel === 'email' ? Mail : Webhook
  return (
    <article className="grid gap-x-8 gap-y-4 rounded-xl border p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex min-w-0 flex-col">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base leading-snug font-semibold">{rule.name}</h2>
          <div className="flex items-center gap-1">
            <Switch
              checked={rule.enabled}
              aria-label={`เปิดใช้กฎ ${rule.name}`}
              onCheckedChange={(enabled) => toggle.mutate({ id: rule.id, enabled })}
            />
            <RuleSheet
              rule={rule}
              trigger={
                <Button variant="ghost" size="icon-lg" aria-label={`แก้กฎ ${rule.name}`}>
                  <Pencil className="text-muted-foreground" aria-hidden />
                </Button>
              }
            />
            <DeleteRule rule={rule} />
          </div>
        </div>
        <p className="mt-1">{describeCondition(rule)}</p>
        <p>
          {route ? (
            <RouteName method={route.method} path={route.path} />
          ) : rule.routeId ? (
            'ไม่มีคำขอของ route นี้แล้ว'
          ) : (
            'ทุก route'
          )}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] break-all text-muted-foreground">
          <Channel className="size-3.5 shrink-0" aria-hidden />
          {rule.target}
        </p>
        {rule.delivery && <Delivery delivery={rule.delivery} />}
        <div className="mt-3 flex items-center gap-3 lg:mt-auto lg:pt-4">
          <RuleStatus rule={rule} />
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {rule.current === null
              ? 'คำขอในช่วงนี้น้อยเกินไป'
              : `ล่าสุด ${formatAlertValue(rule.metric, rule.current)}`}
          </span>
        </div>
      </div>
      <div className="min-w-0">
        <div className={cn('transition-opacity', !rule.enabled && 'opacity-45')}>
          <RuleChart rule={rule} series={rule.series} />
        </div>
        <Incidents rule={rule} />
      </div>
    </article>
  )
}

function RuleStatus({ rule }: { rule: AlertRule }) {
  if (!rule.enabled) return <ToneBadge tone="neutral">ปิดอยู่</ToneBadge>
  if (rule.firing) return <ToneBadge tone="critical">กำลังแจ้งเตือน</ToneBadge>
  // ไม่มีข้อมูลไม่ได้แปลว่าปกติ แอปอาจหยุดส่งข้อมูลไปแล้ว
  if (rule.current === null) return <ToneBadge tone="neutral">ยังประเมินไม่ได้</ToneBadge>
  return <ToneBadge tone="good">ปกติ</ToneBadge>
}

const EVENTS = { firing: 'แจ้งเตือน', recovered: 'แจ้งว่าหายแล้ว' }

/** บอกเมื่อข้อความไปไม่ถึง ไม่อย่างนั้นทีมจะเข้าใจว่าระบบปกติ */
function Delivery({
  delivery: { event, status, sentAt, nextAttemptAt, error },
}: {
  delivery: AlertDelivery
}) {
  if (sentAt)
    return (
      <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
        {EVENTS[event]}ล่าสุด {dateTime(sentAt)} น.
      </p>
    )
  if (!error) return null
  return (
    <p
      className={cn(
        'mt-2 rounded-lg px-3 py-2 text-[13px] tabular-nums',
        status === 'failed' ? 'bg-critical-soft text-critical-ink' : 'bg-warn-soft text-warn-ink',
      )}
    >
      ส่งข้อความ{EVENTS[event]}ไม่สำเร็จ {error}{' '}
      {nextAttemptAt ? `จะลองใหม่เวลา ${time(nextAttemptAt)} น.` : 'ลองครบทุกครั้งแล้ว'}
    </p>
  )
}

function Incidents({ rule: { incidents, metric } }: { rule: AlertRule }) {
  if (!incidents.length)
    return <p className="mt-1 text-[13px] text-muted-foreground">ไม่ได้แจ้งเตือนเลยใน 24 ชั่วโมง</p>
  const rest = incidents.length - INCIDENTS_SHOWN
  return (
    <ul className="mt-1 flex flex-wrap gap-x-5 text-[13px] tabular-nums">
      {incidents.slice(0, INCIDENTS_SHOWN).map((i) => (
        <li key={i.start}>
          {i.end ? `${dateTime(i.start)} ถึง ${time(i.end)} น.` : `ตั้งแต่ ${dateTime(i.start)} น. จนถึงตอนนี้`}{' '}
          <span className="text-muted-foreground">สูงสุด {formatAlertValue(metric, i.peak)}</span>
        </li>
      ))}
      {rest > 0 && <li className="text-muted-foreground">และอีก {rest} ครั้ง</li>}
    </ul>
  )
}

function DeleteRule({ rule }: { rule: AlertRule }) {
  const remove = useDeleteAlert()
  const [open, setOpen] = useState(false)
  const confirmed = useRef(false)
  const confirm = () => {
    confirmed.current = true
    setOpen(false)
  }
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      // ลบหลังหน้าต่างปิดสนิท การ์ดจึงเลื่อนออกให้เห็นและโฟกัสไม่หายไปกับปุ่ม
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen && confirmed.current) remove.mutate(rule.id)
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="icon-lg" aria-label={`ลบกฎ ${rule.name}`} />}>
        <Trash2 className="text-muted-foreground" aria-hidden />
      </DialogTrigger>
      <DialogContent finalFocus={() => (confirmed.current ? pageHeading() : true)}>
        <DialogHeader>
          <DialogTitle>ลบกฎ {rule.name}</DialogTitle>
          <DialogDescription>จะไม่มีการแจ้งเตือนจากกฎนี้อีก และย้อนกลับไม่ได้</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" />}>ยกเลิก</DialogClose>
          <Button variant="destructive" size="lg" onClick={confirm}>
            ลบกฎ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
