import { cn } from 'cn'
import { Mail, Trash2, Webhook } from 'lucide-react'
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
import { dateTime, time } from '~/lib/format'
import { useProject } from '~/lib/scope'
import type { AlertRule } from '~/schemas'
import { describeCondition, METRICS } from './metrics'
import { RuleChart } from './rule-chart'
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
            <DeleteRule rule={rule} />
          </div>
        </div>
        <p className="mt-1">{describeCondition(rule)}</p>
        <p>{route ? <RouteName method={route.method} path={route.path} /> : 'ทุก route'}</p>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] break-all text-muted-foreground">
          <Channel className="size-3.5 shrink-0" aria-hidden />
          {rule.target}
        </p>
        <div className="mt-3 flex items-center gap-3 lg:mt-auto lg:pt-4">
          <RuleStatus rule={rule} />
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {rule.current === null ? 'ข้อมูลไม่พอประเมิน' : `ล่าสุด ${METRICS[rule.metric].show(rule.current)}`}
          </span>
        </div>
      </div>
      <div className={cn('min-w-0 transition-opacity', !rule.enabled && 'opacity-45')}>
        <RuleChart rule={rule} series={rule.series} />
        <Incidents rule={rule} />
      </div>
    </article>
  )
}

function RuleStatus({ rule }: { rule: AlertRule }) {
  if (!rule.enabled) return <ToneBadge tone="neutral">ปิดอยู่</ToneBadge>
  return rule.firing ? (
    <ToneBadge tone="critical">กำลังแจ้งเตือน</ToneBadge>
  ) : (
    <ToneBadge tone="good">ปกติ</ToneBadge>
  )
}

function Incidents({ rule: { incidents, metric } }: { rule: AlertRule }) {
  if (!incidents.length)
    return <p className="mt-1 text-[13px] text-muted-foreground">ไม่เกินเกณฑ์เลยใน 24 ชั่วโมง</p>
  const rest = incidents.length - INCIDENTS_SHOWN
  return (
    <ul className="mt-1 flex flex-wrap gap-x-5 text-[13px] tabular-nums">
      {incidents.slice(0, INCIDENTS_SHOWN).map((i) => (
        <li key={i.start}>
          {dateTime(i.start)} ถึง {i.end ? time(i.end) : 'ตอนนี้'}{' '}
          <span className="text-muted-foreground">สูงสุด {METRICS[metric].show(i.peak)}</span>
        </li>
      ))}
      {rest > 0 && <li className="text-muted-foreground">และอีก {rest} ครั้ง</li>}
    </ul>
  )
}

function DeleteRule({ rule }: { rule: AlertRule }) {
  const remove = useDeleteAlert()
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" size="icon-lg" aria-label={`ลบกฎ ${rule.name}`} />}>
        <Trash2 className="text-muted-foreground" aria-hidden />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ลบกฎ {rule.name}</DialogTitle>
          <DialogDescription>จะไม่มีการแจ้งเตือนจากกฎนี้อีก และย้อนกลับไม่ได้</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" />}>ยกเลิก</DialogClose>
          <Button variant="destructive" size="lg" onClick={() => remove.mutate(rule.id)}>
            ลบกฎ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
