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
import { count, int, percent } from '~/lib/format'
import { queries } from '~/lib/queries'

/** One cell is 0.5% of all traces. */
const CELLS = 200

const PARTS = [
  { key: 'errors', label: 'Failed', color: 'var(--critical)' },
  { key: 'slow', label: 'Slow', color: 'var(--foreground)' },
  { key: 'baseline', label: 'Random sample', color: 'var(--bar)' },
  { key: 'dropped', label: 'Not kept', color: 'var(--border)' },
] as const

const isSame = (a: SamplingPolicy, b: SamplingPolicy) =>
  a.keepErrors === b.keepErrors && a.slowMs === b.slowMs && a.baselinePercent === b.baselinePercent

function useSavePolicy(project: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (policy: SamplingPolicy) => api.saveSamplingPolicy(project, policy),
    onSuccess: (_, policy) => {
      client.setQueryData(queries.samplingPolicy(project).queryKey, policy)
      toast.success('Saved. New traces will follow it within 30 seconds.')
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
      title="Choose which traces to keep"
      note="Vitthas decides once a trace has finished. Request counts, latency and failure rates always cover every request. This only decides which traces can be opened step by step."
    >
      <div className="grid items-start gap-x-12 gap-y-8 rounded-xl border bg-card p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-7">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor={id}>Keep every failed trace</label>
            <Switch
              id={id}
              checked={policy.keepErrors}
              onCheckedChange={(keepErrors) => set({ keepErrors })}
            />
          </div>
          <Control label="Keep every trace slower than" value={`${int(policy.slowMs)} ms`}>
            <Slider
              aria-label="Keep every trace slower than"
              valueText={(v) => `${int(v)} milliseconds`}
              min={50}
              max={5000}
              step={50}
              value={[policy.slowMs]}
              onValueChange={(v) => set({ slowMs: [v].flat()[0] })}
            />
          </Control>
          <Control label="Keep a random sample of the rest" value={`${policy.baselinePercent}%`}>
            <Slider
              aria-label="Keep a random sample of the rest"
              valueText={(v) => `${v} percent`}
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
              Save
            </Button>
            {!unchanged && (
              <Button variant="ghost" size="lg" onClick={() => setPolicy(saved)}>
                Reset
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
  if (data.total === 0)
    return <p className="text-muted-foreground">No traces in the last 24 hours to try this on</p>
  const kept = data.total - data.dropped
  return (
    <div>
      <p aria-live="polite" className="text-[1.625rem] leading-tight font-semibold tabular-nums">
        Keeps {int(kept)} of {count(data.total, 'trace')}
      </p>
      <p className="text-muted-foreground">
        Over the last 24 hours, this would have stored {percent(data.dropped / data.total)} fewer traces.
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
          ? `Loses ${int(data.errorsLost)} of ${count(data.errorsTotal, 'failed trace')}`
          : `Keeps all ${count(data.errorsTotal, 'failed trace')}`}
      </p>
    </div>
  )
}

/** Any part that isn't zero gets at least one cell. */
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
