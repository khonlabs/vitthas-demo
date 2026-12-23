import { useQuery } from '@tanstack/react-query'
import { type FormEvent, type ReactNode, useId, useState } from 'react'
import { RouteSelect } from '~/components/route-select'
import { Segmented } from '~/components/segmented'
import { Button } from '~/components/ui/button'
import { Field, FieldError, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '~/components/ui/input-group'
import { SheetFooter } from '~/components/ui/sheet'
import { minutes } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { AlertConditionSchema, AlertInputSchema, type AlertMetric, AlertMetricSchema } from '~/schemas'
import { METRICS } from './metrics'
import { RuleChart } from './rule-chart'
import { useCreateAlert } from './use-alert-mutations'

const WINDOWS = [15, 30, 60] as const

const INITIAL = {
  name: '',
  metric: 'p95' as AlertMetric,
  routeId: 'all',
  threshold: String(METRICS.p95.suggested),
  windowMinutes: 15,
  channel: 'webhook' as 'webhook' | 'email',
  target: '',
}

export function CreateAlertForm({ onDone }: { onDone: () => void }) {
  const id = useId()
  const [form, setForm] = useState(INITIAL)
  const [submitted, setSubmitted] = useState(false)
  const create = useCreateAlert(onDone)

  const input = { ...form, threshold: form.threshold === '' ? undefined : Number(form.threshold) }
  const parsed = AlertInputSchema.safeParse(input)
  const issue = (field: keyof typeof form) =>
    submitted ? parsed.error?.issues.find((i) => i.path[0] === field)?.message : undefined
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const metric = METRICS[form.metric]

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (parsed.success) create.mutate(parsed.data)
  }
  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        <Preview input={input} />
        <FormField label="ชื่อกฎ" htmlFor={`${id}-name`} error={issue('name')}>
          <Input
            id={`${id}-name`}
            className="h-9"
            value={form.name}
            aria-invalid={!!issue('name')}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="เช่น หน้าสินค้าช้า"
          />
        </FormField>
        <FormField label="เฝ้าดู">
          <Segmented
            label="ค่าที่เฝ้าดู"
            value={form.metric}
            onChange={(next) => set({ metric: next, threshold: String(METRICS[next].suggested) })}
            options={AlertMetricSchema.options.map((value) => ({ value, label: METRICS[value].label }))}
          />
        </FormField>
        <FormField label="Route" htmlFor={`${id}-route`}>
          <RouteSelect
            id={`${id}-route`}
            className="w-full"
            value={form.routeId}
            onChange={(routeId) => set({ routeId })}
          />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label={metric.input} htmlFor={`${id}-threshold`} error={issue('threshold')}>
            <InputGroup className="h-9">
              <InputGroupInput
                id={`${id}-threshold`}
                type="number"
                inputMode="decimal"
                value={form.threshold}
                aria-invalid={!!issue('threshold')}
                onChange={(e) => set({ threshold: e.target.value })}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{metric.unit}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          </FormField>
          <FormField label="ในช่วง">
            <Segmented
              label="ความยาวช่วง"
              value={String(form.windowMinutes)}
              onChange={(v) => set({ windowMinutes: Number(v) })}
              options={WINDOWS.map((m) => ({ value: String(m), label: minutes(m) }))}
              className="[&_button]:px-1!"
            />
          </FormField>
        </div>
        <FormField label="ส่งผ่าน">
          <Segmented
            label="ช่องทาง"
            value={form.channel}
            onChange={(channel) => set({ channel, target: '' })}
            options={[
              { value: 'webhook', label: 'Webhook' },
              { value: 'email', label: 'อีเมล' },
            ]}
          />
        </FormField>
        <FormField
          label={form.channel === 'email' ? 'อีเมลผู้รับ' : 'Webhook URL'}
          htmlFor={`${id}-target`}
          error={issue('target')}
        >
          <Input
            id={`${id}-target`}
            className="h-9"
            type={form.channel === 'email' ? 'email' : 'url'}
            value={form.target}
            aria-invalid={!!issue('target')}
            onChange={(e) => set({ target: e.target.value })}
            placeholder={form.channel === 'email' ? 'dev@example.com' : 'https://example.com/hook'}
          />
        </FormField>
      </div>
      <SheetFooter className="flex-row justify-end border-t px-5">
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          ยกเลิก
        </Button>
        <Button type="submit" size="lg" disabled={create.isPending}>
          สร้างกฎ
        </Button>
      </SheetFooter>
    </form>
  )
}

/** ลองกฎกับข้อมูลจริงย้อนหลังระหว่างกรอก จะได้รู้ก่อนสร้างว่าเกณฑ์นี้เตือนบ่อยแค่ไหน */
function Preview({ input }: { input: unknown }) {
  const { project } = useScope()
  const condition = AlertConditionSchema.safeParse(input).data
  const { data } = useQuery({
    ...queries.alertPreview(project, condition ?? { ...INITIAL, threshold: METRICS.p95.suggested }),
    enabled: !!condition,
  })
  const count = data?.incidents.length ?? 0
  return (
    <div className="rounded-xl bg-muted p-4 [--card:var(--muted)]">
      <p aria-live="polite" className="font-semibold">
        {!condition || !data
          ? 'กรอกเกณฑ์เพื่อดูผลย้อนหลัง'
          : count
            ? `ถ้ามีกฎนี้ จะแจ้งเตือน ${count} ครั้งใน 24 ชั่วโมงที่ผ่านมา`
            : 'ถ้ามีกฎนี้ จะไม่แจ้งเตือนเลยใน 24 ชั่วโมงที่ผ่านมา'}
      </p>
      <div className="mt-2 h-[116px]">
        {condition && data && <RuleChart rule={condition} series={data.series} />}
      </div>
    </div>
  )
}

type FormFieldProps = { label: string; htmlFor?: string; error?: string; children: ReactNode }

function FormField({ label, htmlFor, error, children }: FormFieldProps) {
  return (
    <Field data-invalid={!!error} className="gap-1.5">
      <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      {children}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}
