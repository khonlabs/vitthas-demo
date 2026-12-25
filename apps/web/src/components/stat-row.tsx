import type { Stats } from '@vitthas/contracts'
import { cn } from 'cn'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { AnimatedNumber } from '~/components/animated-number'
import { int, ms, percent } from '~/lib/format'

const ITEMS: { key: keyof Stats; label: string; format: (n: number) => string; upIsBad: boolean }[] = [
  { key: 'p95', label: 'p95 คำขอ 95% เสร็จภายใน', format: ms, upIsBad: true },
  { key: 'p50', label: 'p50 ครึ่งหนึ่งเสร็จภายใน', format: ms, upIsBad: true },
  { key: 'errorRate', label: 'อัตราล้มเหลว', format: percent, upIsBad: true },
  { key: 'count', label: 'จำนวนคำขอ', format: int, upIsBad: false },
]

/** เปลี่ยนไม่ถึง 5% ถือว่าเป็นความผันผวนปกติ */
const NOTABLE = 0.05

type StatRowProps = {
  now: Stats
  /** ช่วงก่อนหน้า null คือไม่มีข้อมูลให้เทียบ ไม่ส่งมาคือไม่ต้องเทียบ */
  before?: Stats | null
}

export function StatRow({ now, before }: StatRowProps) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-4">
      {ITEMS.map(({ key, label, format, upIsBad }) => (
        <div key={key} className="border-t-2 border-foreground/85 pt-2.5">
          <dt className="text-[13px] text-muted-foreground">{label}</dt>
          <dd>
            <span className="block text-3xl leading-tight font-semibold tracking-tight">
              <AnimatedNumber value={now[key]} format={format} />
            </span>
            {before !== undefined && (
              <Change now={now[key]} before={before?.[key]} upIsBad={upIsBad} format={format} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

type ChangeProps = { now: number; before?: number; upIsBad: boolean; format: (n: number) => string }

function Change({ now, before, upIsBad, format }: ChangeProps) {
  if (before === undefined)
    return <span className="text-[13px] text-muted-foreground">ไม่มีช่วงก่อนหน้าให้เทียบ</span>
  // จากศูนย์ขึ้นมาเทียบเป็นสัดส่วนไม่ได้ แต่ถือว่าเพิ่มเสมอ
  const delta = before ? (now - before) / before : now > 0 ? 1 : 0
  const notable = Math.abs(delta) > NOTABLE
  const Icon = delta >= 0 ? ArrowUp : ArrowDown
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[13px] text-muted-foreground tabular-nums">
      {notable ? (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 font-medium',
            upIsBad && (delta > 0 ? 'text-critical-ink' : 'text-good-ink'),
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          {delta > 0 ? 'เพิ่ม' : 'ลด'}
        </span>
      ) : (
        'ใกล้เคียงเดิม'
      )}{' '}
      จาก {format(before)} ช่วงก่อนหน้า
    </span>
  )
}
