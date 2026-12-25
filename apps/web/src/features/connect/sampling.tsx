import { useStore } from '@tanstack/react-form'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { SamplingPolicy, SamplingResult } from '@vitthas/contracts'
import { cn } from 'cn'
import { useId } from 'react'
import { toast } from 'sonner'
import { useAppForm } from '~/components/form'
import { Section } from '~/components/page'
import { SectionError } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Skeleton } from '~/components/ui/skeleton'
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

function useSavePolicy(project: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (policy: SamplingPolicy) => api.saveSamplingPolicy(project, policy),
    onSuccess: (_, policy) => {
      client.setQueryData(queries.samplingPolicy(project).queryKey, policy)
      toast.success('Saved. New traces will follow it within 30 seconds.')
    },
  })
}

export function Sampling({ project }: { project: string }) {
  const { data: saved } = useSuspenseQuery(queries.samplingPolicy(project))
  const save = useSavePolicy(project)
  const form = useAppForm({
    defaultValues: saved,
    // What was just saved is what Reset goes back to from now on
    onSubmit: ({ value, formApi }) =>
      save.mutateAsync(value).then(
        () => formApi.reset(value),
        () => {},
      ),
  })
  const policy = useStore(form.store, (state) => state.values)
  const unchanged = useStore(form.store, (state) => state.isDefaultValue)
  const preview = useQuery({
    ...queries.samplingPreview(project, useDebounced(policy)),
    throwOnError: false,
  })
  const id = useId()
  return (
    <Section
      id="sampling"
      className="scroll-mt-20"
      title="Choose which traces to keep"
      note="Vitthas decides once a trace has finished. Request counts, latency and failure rates always cover every request. This only decides which traces can be opened step by step."
    >
      <div className="grid items-start gap-x-12 gap-y-8 rounded-xl border bg-card p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <form.AppForm>
          <form.FormBody error={save.error} className="space-y-7">
            <form.Field name="keepErrors">
              {(field) => (
                <div className="flex items-center justify-between gap-4">
                  <label htmlFor={id}>Keep every failed trace</label>
                  <Switch
                    id={id}
                    checked={field.state.value}
                    onCheckedChange={(checked) => field.handleChange(checked)}
                  />
                </div>
              )}
            </form.Field>
            <form.AppField name="slowMs">
              {(field) => (
                <field.SliderField
                  label="Keep every trace slower than"
                  min={50}
                  max={5000}
                  step={50}
                  format={(value) => `${int(value)} ms`}
                  spoken={(value) => `${int(value)} milliseconds`}
                />
              )}
            </form.AppField>
            <form.AppField name="baselinePercent">
              {(field) => (
                <field.SliderField
                  label="Keep a random sample of the rest"
                  min={0}
                  max={100}
                  format={(value) => `${value}%`}
                  spoken={(value) => `${value} percent`}
                />
              )}
            </form.AppField>
            <div className="flex flex-wrap items-center gap-3">
              <form.SubmitButton disabled={unchanged} className="w-auto px-5">
                Save
              </form.SubmitButton>
              {!unchanged && (
                <Button variant="ghost" size="lg" onClick={() => form.reset()}>
                  Reset
                </Button>
              )}
            </div>
          </form.FormBody>
        </form.AppForm>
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
