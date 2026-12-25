import type { TraceSummary } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'
import { cn } from 'cn'
import { CircleAlert, CircleCheck, type LucideIcon, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '~/components/ui/badge'
import { useProject } from '~/lib/scope'

const TONES: Record<Tone, { className: string; Icon?: LucideIcon }> = {
  critical: { className: 'bg-critical-soft text-critical-ink', Icon: CircleAlert },
  warn: { className: 'bg-warn-soft text-warn-ink', Icon: TriangleAlert },
  good: { className: 'bg-good-soft text-good-ink', Icon: CircleCheck },
  neutral: { className: 'bg-muted text-muted-foreground' },
}
export type Tone = 'critical' | 'warn' | 'good' | 'neutral'

/** สถานะ มีไอคอนกำกับเสมอ ไม่ใช้สีอย่างเดียว */
export function ToneBadge({
  tone,
  className,
  children,
}: {
  tone: Tone
  className?: string
  children: ReactNode
}) {
  const { className: color, Icon } = TONES[tone]
  return (
    <Badge variant="secondary" className={cn('h-6 rounded-md px-2 text-[13px]', color, className)}>
      {Icon && <Icon aria-hidden />}
      {children}
    </Badge>
  )
}

type StatusCodeProps = Pick<TraceSummary, 'status' | 'failed'>

/** งานเบื้องหลังไม่มีรหัส HTTP จึงบอกแค่ผล */
export const statusLabel = ({ status, failed }: StatusCodeProps) =>
  status === null ? (failed ? 'ล้มเหลว' : 'สำเร็จ') : String(status)

export function StatusCode({ status, failed }: StatusCodeProps) {
  const tone = failed ? 'critical' : (status ?? 0) >= 400 ? 'warn' : 'neutral'
  return (
    <ToneBadge tone={tone} className="font-mono">
      {statusLabel({ status, failed })}
    </ToneBadge>
  )
}

export function RouteName({ method, path, className }: { method: string; path: string; className?: string }) {
  return (
    <span className={cn('font-mono text-[13px] whitespace-nowrap', className)}>
      <span className="text-muted-foreground">{method}</span> <span className="font-medium">{path}</span>
    </span>
  )
}

export function ServiceTag({ service }: { service: string }) {
  const framework = useProject().services.find((s) => s.id === service)?.framework ?? ''
  return (
    <span className="whitespace-nowrap">
      {service} <span className="text-[13px] text-muted-foreground">{frameworkLabel(framework)}</span>
    </span>
  )
}
