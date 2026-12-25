import type { AlertDelivery, AlertRule } from '@vitthas/contracts'
import { describeCondition, formatAlertValue } from '@vitthas/core/alert'
import { cn } from 'cn'
import { Pencil, Trash2 } from 'lucide-react'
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
import { ALERT_CHANNELS } from '~/lib/alert-channels'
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
  const { Icon: ChannelIcon } = ALERT_CHANNELS[rule.channel]
  return (
    <article className="grid gap-x-8 gap-y-4 rounded-xl border bg-card p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex min-w-0 flex-col">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base leading-snug font-semibold">{rule.name}</h2>
          <div className="flex items-center gap-1">
            <Switch
              checked={rule.enabled}
              aria-label={`Turn on ${rule.name}`}
              onCheckedChange={(enabled) => toggle.mutate({ id: rule.id, enabled })}
            />
            <RuleSheet
              rule={rule}
              trigger={
                <Button variant="ghost" size="icon-lg" aria-label={`Edit ${rule.name}`}>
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
            'This route has no requests anymore'
          ) : (
            'All routes'
          )}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] break-all text-muted-foreground">
          <ChannelIcon className="size-3.5 shrink-0" aria-hidden />
          {rule.target}
        </p>
        {rule.delivery && <Delivery delivery={rule.delivery} />}
        <div className="mt-3 flex items-center gap-3 lg:mt-auto lg:pt-4">
          <RuleStatus rule={rule} />
          <span className="text-[13px] text-muted-foreground tabular-nums">
            {rule.current === null
              ? 'Too few requests in this window'
              : `Now ${formatAlertValue(rule.metric, rule.current)}`}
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
  if (!rule.enabled) return <ToneBadge tone="neutral">Off</ToneBadge>
  if (rule.firing) return <ToneBadge tone="critical">Firing</ToneBadge>
  // No data doesn't mean all is well. The app may have stopped sending.
  if (rule.current === null) return <ToneBadge tone="neutral">Not enough data</ToneBadge>
  return <ToneBadge tone="good">OK</ToneBadge>
}

const EVENTS = { firing: 'alert', recovered: 'recovery message' }

/** Says when a message didn't arrive. Otherwise the team would think all is well. */
function Delivery({
  delivery: { event, status, sentAt, nextAttemptAt, error },
}: {
  delivery: AlertDelivery
}) {
  if (sentAt)
    return (
      <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
        Last {EVENTS[event]} sent on {dateTime(sentAt)}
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
      The {EVENTS[event]} could not be sent. {error}{' '}
      {nextAttemptAt ? `Trying again at ${time(nextAttemptAt)}.` : 'No more tries left.'}
    </p>
  )
}

function Incidents({ rule: { incidents, metric } }: { rule: AlertRule }) {
  if (!incidents.length)
    return <p className="mt-1 text-[13px] text-muted-foreground">No alerts in the last 24 hours</p>
  const rest = incidents.length - INCIDENTS_SHOWN
  return (
    <ul className="mt-1 flex flex-wrap gap-x-5 text-[13px] tabular-nums">
      {incidents.slice(0, INCIDENTS_SHOWN).map((i) => (
        <li key={i.start}>
          {i.end ? `${dateTime(i.start)} to ${time(i.end)}` : `Since ${dateTime(i.start)}`}{' '}
          <span className="text-muted-foreground">highest {formatAlertValue(metric, i.peak)}</span>
        </li>
      ))}
      {rest > 0 && <li className="text-muted-foreground">and {rest} more</li>}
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
      // Delete once the dialog has closed, so the card is seen leaving and focus isn't lost with the button
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen && confirmed.current) remove.mutate(rule.id)
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="icon-lg" aria-label={`Delete ${rule.name}`} />}>
        <Trash2 className="text-muted-foreground" aria-hidden />
      </DialogTrigger>
      <DialogContent finalFocus={() => (confirmed.current ? pageHeading() : true)}>
        <DialogHeader>
          <DialogTitle>Delete {rule.name}?</DialogTitle>
          <DialogDescription>This rule will stop alerting. This can't be undone.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" />}>Cancel</DialogClose>
          <Button variant="destructive" size="lg" onClick={confirm}>
            Delete rule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
