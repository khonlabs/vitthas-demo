import { createLink } from '@tanstack/react-router'
import { ChevronRight, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { ServiceIdSchema, type Range, type Scope, type ServiceId } from '~/schemas'
import { useUi } from '~/stores/ui'
import { SERVICES } from '~/mocks/fixtures'
import { FRAMEWORK_LABEL } from './layers'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export function Card({ className, ...p }: ComponentProps<'section'>) {
  return <section className={cx('border-border bg-card rounded-lg border', className)} {...p} />
}

export function CardHead({ title, note, children }: { title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-3.5 pb-2">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note && <p className="text-muted-foreground text-[13px]">{note}</p>}
      </div>
      {children}
    </div>
  )
}

export function PageHead({ title, note, back, children }: { title: ReactNode; note?: ReactNode; back?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back && <nav className="text-muted-foreground mb-1 flex items-center gap-1 text-[13px] [&_a:hover]:underline">{back}<ChevronRight size={14} aria-hidden /></nav>}
        <h1 className="text-[22px] leading-snug font-semibold break-words">{title}</h1>
        {note && <div className="text-muted-foreground mt-0.5 max-w-[95ch]">{note}</div>}
      </div>
      {children}
    </header>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string
}) {
  return (
    <div role="group" aria-label={label} className="border-border bg-card inline-flex h-9 rounded-md border p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx('rounded-[4px] px-3 text-[13px] whitespace-nowrap', o.value === value ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

const RANGES: { value: Range; label: string }[] = [
  { value: '1h', label: '1 ชม.' },
  { value: '6h', label: '6 ชม.' },
  { value: '24h', label: '24 ชม.' },
]

export function ScopeBar({ range = true, service = true }: { range?: boolean; service?: boolean }) {
  const ui = useUi()
  return (
    <div className="flex flex-wrap items-center gap-2">
      {range && <Segmented label="ช่วงเวลา" value={ui.range} options={RANGES} onChange={ui.setRange} />}
      {service && (
        <select aria-label="บริการ" value={ui.service} onChange={(e) => ui.setService(e.target.value as Scope['service'])}>
          <option value="all">ทุกบริการ</option>
          {ServiceIdSchema.options.map((s) => (
            <option key={s} value={s}>{s} ({FRAMEWORK_LABEL[SERVICES[s].framework]})</option>
          ))}
        </select>
      )}
    </div>
  )
}

export function Button({ kind = 'plain', className, ...p }: ComponentProps<'button'> & { kind?: 'plain' | 'primary' }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-3.5 text-[13px] font-medium whitespace-nowrap disabled:opacity-50',
        kind === 'primary' ? 'bg-primary text-primary-foreground hover:opacity-90' : 'border-border bg-card hover:bg-muted border',
        className,
      )}
      {...p}
    />
  )
}

const TONES = {
  critical: { box: 'bg-critical-soft text-critical-ink', Icon: CircleAlert },
  warn: { box: 'bg-warn-soft text-warn-ink', Icon: TriangleAlert },
  good: { box: 'bg-good-soft text-good-ink', Icon: CircleCheck },
  neutral: { box: 'bg-muted text-muted-foreground', Icon: null },
}
export type Tone = keyof typeof TONES

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const { box, Icon } = TONES[tone]
  return (
    <span className={cx('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', box)}>
      {Icon && <Icon size={12} aria-hidden />}
      {children}
    </span>
  )
}

export const StatusBadge = ({ status }: { status: number }) => (
  <Badge tone={status >= 500 ? 'critical' : status >= 400 ? 'warn' : 'neutral'}>{status}</Badge>
)

export function RouteName({ method, path }: { method: string; path: string }) {
  return (
    <span className="font-mono text-[13px]">
      <span className="text-muted-foreground inline-block min-w-10">{method}</span> <span className="font-medium">{path}</span>
    </span>
  )
}

export function ServiceTag({ service }: { service: ServiceId }) {
  return (
    <span className="whitespace-nowrap">
      {service} <span className="text-muted-foreground text-xs">{FRAMEWORK_LABEL[SERVICES[service].framework]}</span>
    </span>
  )
}

export function Loading({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="กำลังโหลด" className="space-y-3 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="bg-muted h-5 animate-pulse rounded" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="text-muted-foreground mt-1">{children}</div>}
    </div>
  )
}

export const TableWrap = ({ children, stale }: { children: ReactNode; stale?: boolean }) => (
  <div className={cx('overflow-x-auto transition-opacity', stale && 'opacity-60')}>
    <table className="w-full border-collapse text-left [&_td]:px-4 [&_td]:py-2.5 [&_th]:px-4 [&_th]:py-2 [&_th]:text-[13px] [&_th]:whitespace-nowrap [&_tbody_tr]:border-t [&_tbody_tr]:border-border">
      {children}
    </table>
  </div>
)

export const ROW = 'relative hover:bg-muted/60'

const PlainAnchor = (p: ComponentProps<'a'>) => (
  <a {...p} className="text-primary font-medium underline-offset-2 hover:underline" />
)
/** ลิงก์ในเนื้อหา ตรวจ type ของ to, params, search เหมือน Link ปกติ */
export const TextLink = createLink(PlainAnchor)
