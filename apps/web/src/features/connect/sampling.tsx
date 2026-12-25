import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { SamplingPolicy, SamplingResult } from '@vitthas/contracts'
import { cn } from 'cn'
import { type ReactNode, useId, useState } from 'react'
import { toast } from 'sonner'
import { Section } from '~/components/page'
import { SectionError } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Skeleton } from '~/components/ui/skeleton'
import { Slider } from '~/components/ui/slider'
import { Switch } from '~/components/ui/switch'
import { useDebounced } from '~/hooks/use-debounced'
import { api } from '~/lib/api'
import { int, percent } from '~/lib/format'
import { queries } from '~/lib/queries'

/** หนึ่งช่องคือ 0.5% ของ trace ทั้งหมด */
const CELLS = 200

const PARTS = [
  { key: 'errors', label: 'ล้มเหลว', color: 'var(--critical)' },
  { key: 'slow', label: 'ช้า', color: 'var(--foreground)' },
  { key: 'baseline', label: 'สุ่มเก็บ', color: 'var(--primary)' },
  { key: 'dropped', label: 'ไม่เก็บ', color: 'var(--border)' },
] as const

const isSame = (a: SamplingPolicy, b: SamplingPolicy) =>
  a.keepErrors === b.keepErrors && a.slowMs === b.slowMs && a.baselinePercent === b.baselinePercent

function useSavePolicy(project: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (policy: SamplingPolicy) => api.saveSamplingPolicy(project, policy),
    onSuccess: (_, policy) => {
      client.setQueryData(queries.samplingPolicy(project).queryKey, policy)
      toast.success('บันทึกแล้ว มีผลกับ trace ใหม่ภายใน 30 วินาที')
    },
    onError: (error) => toast.error(error.message),
  })
}

export function Sampling({ project }: { project: string }) {
  const { data: saved } = useSuspenseQuery(queries.samplingPolicy(project))
  const [policy, setPolicy] = useState(saved)
  const preview = useQuery({
    ...queries.samplingPreview(project, useDebounced(policy)),
    throwOnError: false,
  })
  const save = useSavePolicy(project)
  const set = (patch: Partial<SamplingPolicy>) => setPolicy((p) => ({ ...p, ...patch }))
  const unchanged = isSame(policy, saved)
  const id = useId()
  return (
    <Section
      id="sampling"
      className="scroll-mt-20"
      title="เลือกว่าจะเก็บ trace ไหน"
      note="ระบบรอให้ trace จบก่อนจึงตัดสินใจ จำนวนคำขอ latency และอัตราล้มเหลวนับจากทุกคำขอเสมอ ค่านี้เลือกแค่ว่า trace ไหนเปิดดูลำดับการทำงานได้"
    >
      <div className="grid items-start gap-x-12 gap-y-8 rounded-xl border p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-7">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor={id}>เก็บทุก trace ที่ล้มเหลว</label>
            <Switch
              id={id}
              checked={policy.keepErrors}
              onCheckedChange={(keepErrors) => set({ keepErrors })}
            />
          </div>
          <Control label="เก็บทุก trace ที่ช้ากว่า" value={`${int(policy.slowMs)} ms`}>
            <Slider
              aria-label="เก็บทุก trace ที่ช้ากว่า"
              valueText={(v) => `${int(v)} มิลลิวินาที`}
              min={50}
              max={5000}
              step={50}
              value={[policy.slowMs]}
              onValueChange={(v) => set({ slowMs: [v].flat()[0] })}
            />
          </Control>
          <Control label="สุ่มเก็บที่เหลือ" value={`${policy.baselinePercent}%`}>
            <Slider
              aria-label="สุ่มเก็บที่เหลือ"
              valueText={(v) => `${v} เปอร์เซ็นต์`}
              min={0}
              max={100}
              value={[policy.baselinePercent]}
              onValueChange={(v) => set({ baselinePercent: [v].flat()[0] })}
            />
          </Control>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="lg"
              focusableWhenDisabled
              disabled={unchanged || save.isPending}
              onClick={() => save.mutate(policy)}
            >
              บันทึก
            </Button>
            {!unchanged && (
              <Button variant="ghost" size="lg" onClick={() => setPolicy(saved)}>
                คืนค่าเดิม
              </Button>
            )}
          </div>
        </div>
        {preview.isPending && <Skeleton className="h-64" />}
        {preview.data && <Result data={preview.data} />}
        {preview.isError && <SectionError query={preview} />}
      </div>
    </Section>
  )
}

function Result({ data }: { data: SamplingResult }) {
  if (data.total === 0) return <p className="text-muted-foreground">ยังไม่มี trace ใน 24 ชั่วโมงล่าสุดให้ลองดูผล</p>
  const kept = data.total - data.dropped
  return (
    <div>
      <p aria-live="polite" className="text-[1.625rem] leading-tight font-semibold tabular-nums">
        เก็บ {int(kept)} จาก {int(data.total)} trace
      </p>
      <p className="text-muted-foreground">
        ถ้าใช้ค่านี้ใน 24 ชั่วโมงที่ผ่านมา จะลดจำนวนที่ต้องเก็บลง {percent(data.dropped / data.total)}
      </p>
      <div
        aria-hidden
        className="mt-4 grid grid-cols-[repeat(25,minmax(0,1fr))] gap-[3px] sm:grid-cols-[repeat(40,minmax(0,1fr))]"
      >
        {cellColors(data).map((color, i) => (
          <span
            key={i}
            className="aspect-square rounded-[2px] transition-colors duration-300"
            style={{ background: color }}
          />
        ))}
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
        {PARTS.map((p) => (
          <div key={p.key}>
            <dt className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: p.color }} />
              {p.label}
            </dt>
            <dd className="font-semibold tabular-nums">{int(data[p.key])}</dd>
          </div>
        ))}
      </dl>
      <p className={cn('mt-4', data.errorsLost > 0 && 'font-medium text-critical-ink')}>
        {data.errorsLost > 0
          ? `trace ที่ล้มเหลวหายไป ${int(data.errorsLost)} จาก ${int(data.errorsTotal)}`
          : `เก็บ trace ที่ล้มเหลวครบทั้ง ${int(data.errorsTotal)}`}
      </p>
    </div>
  )
}

/** ส่วนที่มีค่าแม้น้อยมากต้องเห็นอย่างน้อยหนึ่งช่อง */
function cellColors(data: SamplingResult) {
  const colors = PARTS.flatMap(({ key, color }) => {
    const cells = data[key] && Math.max(1, Math.round((data[key] / data.total) * CELLS))
    return Array.from({ length: cells }, () => color)
  })
  return Array.from({ length: CELLS }, (_, i) => colors[i] ?? PARTS[3].color)
}

const Control = ({ label, value, children }: { label: string; value: string; children: ReactNode }) => (
  <div>
    <p className="mb-3 flex justify-between gap-4">
      {label} <strong className="font-semibold tabular-nums">{value}</strong>
    </p>
    {children}
  </div>
)
